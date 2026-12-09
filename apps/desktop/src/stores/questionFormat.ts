import { create } from "zustand";

/** How copied strategic questions are prefixed. Kept on this PC. */
export type QuestionFormat = "number" | "q" | "dash" | "bullet" | "none";

export const QUESTION_FORMATS: { value: QuestionFormat; label: string; prefix: (i: number) => string }[] = [
  { value: "number", label: "1.", prefix: (i) => `${i + 1}. ` },
  { value: "q", label: "Q1:", prefix: (i) => `Q${i + 1}: ` },
  { value: "dash", label: "-", prefix: () => "- " },
  { value: "bullet", label: "•", prefix: () => "• " },
  { value: "none", label: "None", prefix: () => "" },
];

const KEY = "helm.questions.format";

function load(): QuestionFormat {
  const v = localStorage.getItem(KEY);
  return QUESTION_FORMATS.some((f) => f.value === v) ? (v as QuestionFormat) : "number";
}

interface QuestionFormatStore {
  format: QuestionFormat;
  setFormat: (format: QuestionFormat) => void;
}

export const useQuestionFormat = create<QuestionFormatStore>((set) => ({
  format: load(),
  setFormat: (format) => {
    localStorage.setItem(KEY, format);
    set({ format });
  },
}));

/** The questions as copied text, one per line, with the chosen prefix. */
export function formatQuestions(questions: string[], format: QuestionFormat): string {
  const f = QUESTION_FORMATS.find((x) => x.value === format) ?? QUESTION_FORMATS[0]!;
  return questions.map((q, i) => `${f.prefix(i)}${q}`).join("\n");
}
