/* Correção das avaliações: funções puras (sem banco e sem "server-only", para testar direto). */

import type { AssessmentOption } from "../../types/database";

export interface GradableQuestion {
  id: string;
  options: readonly AssessmentOption[];
  correct_option_id: string;
}

export interface Grade {
  correctCount: number;
  questionCount: number;
  /** 0 a 100, com duas casas. */
  scorePercent: number;
  passed: boolean;
}

export interface AttemptSummary {
  attemptsUsed: number;
  /** Melhor nota entre as tentativas; null sem tentativa. */
  bestScore: number | null;
  passed: boolean;
  /** null = ilimitadas. */
  attemptsLeft: number | null;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Vale só se cada pergunta foi respondida com uma das alternativas dela, sem chaves a mais. */
export function isValidAnswers(
  questions: readonly Pick<GradableQuestion, "id" | "options">[],
  answers: unknown,
): answers is Record<string, string> {
  if (questions.length === 0 || typeof answers !== "object" || answers === null || Array.isArray(answers)) return false;
  if (Object.keys(answers).length !== questions.length) return false;
  const given = answers as Record<string, unknown>;
  return questions.every(
    (question) => Object.hasOwn(given, question.id) && question.options.some((option) => option.id === given[question.id]),
  );
}

/** `answers` já conferido por isValidAnswers. */
export function gradeAttempt(
  questions: readonly GradableQuestion[],
  answers: Readonly<Record<string, string>>,
  passingScorePercent: number,
): Grade {
  const correctCount = questions.filter((question) => answers[question.id] === question.correct_option_id).length;
  const questionCount = questions.length;
  const scorePercent = questionCount === 0 ? 0 : Math.round((correctCount / questionCount) * 10_000) / 100;
  return { correctCount, questionCount, scorePercent, passed: scorePercent >= passingScorePercent };
}

export function summarizeAttempts(
  attempts: readonly { score_percent: number; passed: boolean }[],
  maxAttempts: number | null,
): AttemptSummary {
  return {
    attemptsUsed: attempts.length,
    bestScore: attempts.length === 0 ? null : Math.max(...attempts.map((attempt) => attempt.score_percent)),
    passed: attempts.some((attempt) => attempt.passed),
    attemptsLeft: maxAttempts === null ? null : Math.max(0, maxAttempts - attempts.length),
  };
}

export function formatPercent(value: number): string {
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}
