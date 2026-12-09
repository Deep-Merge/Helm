//! Runs the Helm Python API as a child process of the app.
//!
//! - Picks a free localhost port and a random per-launch token. The API accepts
//!   that token as the desktop user (see `apps/api/auth.py`), so there is no login.
//! - The child is placed in a Windows job object that kills it (and anything it
//!   spawned) when the app exits or crashes, so no API is ever left behind.
//! - A supervisor thread restarts the API if it stops, with a growing delay.
//! - Status changes are sent to the UI as the `api:status` event.

use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation, SetInformationJobObject,
    TerminateJobObject,
};
use windows::core::PCWSTR;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ApiState {
    Starting,
    Ready,
    Down,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiStatus {
    pub state: ApiState,
    pub base_url: String,
    pub token: String,
    pub message: Option<String>,
    pub restarts: u32,
    pub log_path: String,
}

pub struct ApiManager {
    status: Mutex<ApiStatus>,
    stopping: AtomicBool,
    api_dir: PathBuf,
    log_path: PathBuf,
}

/// Job object handle, kept open for the life of the process (closing it kills the API).
static JOB: OnceLock<isize> = OnceLock::new();

impl ApiManager {
    pub fn new(log_dir: &Path) -> Arc<Self> {
        let port = free_port().unwrap_or(8765);
        let log_path = log_dir.join("api.log");
        Arc::new(Self {
            status: Mutex::new(ApiStatus {
                state: ApiState::Starting,
                base_url: format!("http://127.0.0.1:{port}"),
                token: random_token(),
                message: None,
                restarts: 0,
                log_path: log_path.display().to_string(),
            }),
            stopping: AtomicBool::new(false),
            api_dir: api_dir(),
            log_path,
        })
    }

    pub fn status(&self) -> ApiStatus {
        self.status.lock().expect("api status lock").clone()
    }

    /// Starts the API and keeps it running on a background thread.
    pub fn start(self: &Arc<Self>, app: AppHandle) {
        let this = Arc::clone(self);
        std::thread::Builder::new()
            .name("api-supervisor".into())
            .spawn(move || this.supervise(&app))
            .expect("spawn api supervisor");
    }

    /// Kills the API (called when the app exits).
    pub fn stop(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        if let Some(&job) = JOB.get() {
            // SAFETY: `job` is a job handle created by `job_handle` and never closed.
            unsafe {
                let _ = TerminateJobObject(HANDLE(job as *mut _), 0);
            }
        }
    }

    fn set(&self, app: &AppHandle, state: ApiState, message: Option<String>) {
        let snapshot = {
            let mut s = self.status.lock().expect("api status lock");
            s.state = state;
            s.message = message;
            s.clone()
        };
        let _ = app.emit("api:status", snapshot);
    }

    fn supervise(&self, app: &AppHandle) {
        let mut delay = Duration::from_secs(2);
        loop {
            if self.stopping.load(Ordering::SeqCst) {
                return;
            }
            self.set(app, ApiState::Starting, None);
            let started = Instant::now();
            match self.run_once(app) {
                Ok(()) => {}
                Err(e) => tracing::error!(error = %e, "api run failed"),
            }
            if self.stopping.load(Ordering::SeqCst) {
                return;
            }
            // A run that stayed up a while resets the backoff.
            if started.elapsed() > Duration::from_secs(120) {
                delay = Duration::from_secs(2);
            }
            {
                let mut s = self.status.lock().expect("api status lock");
                s.restarts += 1;
            }
            let msg = self.status().message.unwrap_or_else(|| "The API stopped.".into());
            self.set(app, ApiState::Down, Some(format!("{msg} Restarting in {}s…", delay.as_secs())));
            std::thread::sleep(delay);
            delay = (delay * 2).min(Duration::from_secs(30));
        }
    }

    /// Spawns the API, waits for /health, then blocks until the process exits.
    fn run_once(&self, app: &AppHandle) -> Result<(), String> {
        let (base_url, token) = {
            let s = self.status.lock().expect("api status lock");
            (s.base_url.clone(), s.token.clone())
        };
        let port = base_url.rsplit(':').next().unwrap_or("8765").to_string();

        if !self.api_dir.join("serve.py").exists() {
            let msg = format!("API folder not found: {}", self.api_dir.display());
            self.set(app, ApiState::Down, Some(msg.clone()));
            return Err(msg);
        }
        let python = python_exe().map_err(|e| {
            self.set(app, ApiState::Down, Some(e.clone()));
            e
        })?;

        let log = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log_path)
            .map_err(|e| format!("open api log: {e}"))?;
        let mut log_header = log.try_clone().map_err(|e| e.to_string())?;
        let _ = writeln!(log_header, "\n---- starting API on {base_url} with {} ----", python.display());

        let mut child = Command::new(&python)
            .args(["serve.py", "--host", "127.0.0.1", "--port", &port])
            .current_dir(&self.api_dir)
            .env("DESKTOP_TOKEN", &token)
            .env("CORS_ORIGINS", "http://tauri.localhost,http://127.0.0.1:5180,http://localhost:5180")
            // Live discovery: check Freelancer every 6 s (see services/live_poller.py).
            .env("DISCOVER_POLL_SEC", "6")
            .env("PYTHONUNBUFFERED", "1")
            .env("PYTHONUTF8", "1")
            .stdin(Stdio::null())
            .stdout(Stdio::from(log.try_clone().map_err(|e| e.to_string())?))
            .stderr(Stdio::from(log))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("start API: {e}"))?;

        if let Some(job) = job_handle() {
            // SAFETY: both handles are valid; the child handle lives as long as `child`.
            unsafe {
                let _ = AssignProcessToJobObject(HANDLE(job as *mut _), HANDLE(child.as_raw_handle()));
            }
        }

        let deadline = Instant::now() + STARTUP_TIMEOUT;
        let mut ready = false;
        while Instant::now() < deadline {
            if let Ok(Some(code)) = child.try_wait() {
                let msg = format!("The API exited during startup ({code}). See {}", self.log_path.display());
                self.set(app, ApiState::Down, Some(msg.clone()));
                return Err(msg);
            }
            if health_ok(&port) {
                ready = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(400));
        }
        if !ready {
            let _ = child.kill();
            let msg = format!("The API did not answer within {}s. See {}", STARTUP_TIMEOUT.as_secs(), self.log_path.display());
            self.set(app, ApiState::Down, Some(msg.clone()));
            return Err(msg);
        }

        tracing::info!(%base_url, "api ready");
        self.set(app, ApiState::Ready, None);
        let code = child.wait().map_err(|e| e.to_string())?;
        let msg = format!("The API stopped ({code}).");
        self.status.lock().expect("api status lock").message = Some(msg.clone());
        Err(msg)
    }
}

/// `apps/api`: next to the app in development; `HELM_API_DIR` overrides.
fn api_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("HELM_API_DIR") {
        return dir.into();
    }
    Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("..").join("api")
}

/// The Python interpreter: `HELM_PYTHON`, then `apps/api/.venv`, then the `py` launcher's
/// real interpreter (resolved so the job object holds python.exe itself, not the launcher).
fn python_exe() -> Result<PathBuf, String> {
    if let Some(p) = std::env::var_os("HELM_PYTHON") {
        return Ok(p.into());
    }
    let venv = api_dir().join(".venv").join("Scripts").join("python.exe");
    if venv.exists() {
        return Ok(venv);
    }
    let out = Command::new("py")
        .args(["-3", "-c", "import sys; print(sys.executable)"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|_| "Python was not found. Install Python 3 or set HELM_PYTHON.".to_string())?;
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !out.status.success() || path.is_empty() {
        return Err("Python was not found. Install Python 3 or set HELM_PYTHON.".into());
    }
    Ok(path.into())
}

fn free_port() -> Option<u16> {
    TcpListener::bind("127.0.0.1:0").ok()?.local_addr().ok().map(|a| a.port())
}

fn random_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("random token");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn health_ok(port: &str) -> bool {
    let Ok(addr) = format!("127.0.0.1:{port}").parse() else { return false };
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(500)) else { return false };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    if stream.write_all(b"GET /health HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n").is_err() {
        return false;
    }
    let mut buf = [0u8; 16];
    let n = stream.read(&mut buf).unwrap_or(0);
    let head = String::from_utf8_lossy(&buf[..n]);
    head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
}

/// A job object that kills its processes when the last handle closes (app exit or crash).
fn job_handle() -> Option<isize> {
    if let Some(&job) = JOB.get() {
        return Some(job);
    }
    // SAFETY: plain Win32 calls with valid arguments; the handle is intentionally never closed.
    let job = unsafe {
        let job = CreateJobObjectW(None, PCWSTR::null()).ok()?;
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        )
        .ok()?;
        job.0 as isize
    };
    Some(*JOB.get_or_init(|| job))
}
