"""Production launcher for the Helm API.

Use this instead of `python -m uvicorn main:app` on Windows.

Why: uvicorn's default Windows event loop (ProactorEventLoop) closes the
*listening* socket when a single incoming connection fails during accept
(e.g. WinError 64 "The specified network name is no longer available" when a
client hangs up mid-connect). The process keeps running but stops accepting
connections, so the dashboard gets 500s until the API is restarted.
The SelectorEventLoop just drops the failed connection and keeps serving.

Usage: python serve.py [--host 127.0.0.1] [--port 8000]
"""

import argparse
import asyncio
import sys

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Helm API")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    config = uvicorn.Config("main:app", host=args.host, port=args.port)
    server = uvicorn.Server(config)

    if sys.platform == "win32":
        asyncio.run(server.serve(), loop_factory=asyncio.SelectorEventLoop)
    else:
        server.run()


if __name__ == "__main__":
    main()
