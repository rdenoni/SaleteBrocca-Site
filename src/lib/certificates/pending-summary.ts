import type { PendingItem } from "./eligibility";

/* Acima disso, as pendências de quiz de aula viram uma linha só (a lista completa fica em "Quizzes das aulas"). */
export const MAX_LESSON_QUIZ_LINES = 5;

/** Linhas da lista "Para receber o certificado": até 5 quizzes de aula pendentes aparecem um a um; mais que isso, juntos. */
export function summarizePending(pending: readonly PendingItem[]): { key: string; message: string }[] {
  const lessonQuizzes = pending.filter((item) => item.group === "lesson_quiz");
  const collapse = lessonQuizzes.length > MAX_LESSON_QUIZ_LINES;
  const lines = pending
    .filter((item) => !collapse || item.group !== "lesson_quiz")
    .map((item) => ({ key: item.code + item.message, message: item.message }));
  if (!collapse) return lines;
  return [
    ...lines,
    {
      key: "lesson_quizzes",
      message: `Faltam ${lessonQuizzes.length} quizzes de aula. A lista completa está abaixo, em “Quizzes das aulas”.`,
    },
  ];
}
