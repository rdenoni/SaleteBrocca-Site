/* Regra única de elegibilidade ao certificado (docs/13, seção 0). Pura: tudo entra por parâmetro, lido do banco no
   servidor. Só `lesson_progress` conta como aula concluída; tempo de vídeo nunca entra. */
import { lessonQuizLabel } from "../assessments/lesson-quiz";
import { enrollmentGrantsAccess, type EnrollmentAccessFields } from "../content/enrollment-access";

export interface EligibilityAttempt {
  score_percent: number;
  passed: boolean;
}

export interface EligibilityAssessment {
  id: string;
  kind: "module_quiz" | "lesson_quiz" | "final";
  module_number: number | null;
  /** Só em quiz de aula (ex.: M01_A02). */
  lesson_code?: string | null;
  title: string;
  is_required: boolean;
  is_published: boolean;
  passing_score_percent: number;
  /** Tentativas deste aluno. */
  attempts: readonly EligibilityAttempt[];
}

export interface EligibilityInput {
  /** Matrículas do aluno neste curso, de qualquer status. */
  enrollments: readonly EnrollmentAccessFields[];
  nowMs?: number;
  requiredLessonCodes: readonly string[];
  completedLessonCodes: readonly string[];
  assessments: readonly EligibilityAssessment[];
  studentName: string | null;
  config: { enabled: boolean; workloadMinutes: number | null };
  /** Reemissão pelo painel: aceita matrícula vencida, mas não reembolsada, estornada ou cancelada. */
  allowExpiredEnrollment?: boolean;
}

/** `not_available` e `final_unavailable` são pendências do curso, não do aluno. */
export type PendingCode =
  | "not_available"
  | "enrollment"
  | "lessons"
  | "assessment"
  | "final_unavailable"
  | "name";

export interface PendingItem {
  code: PendingCode;
  message: string;
  /** Pendência de quiz de aula: a tela pode juntar muitas numa linha só. */
  group?: "lesson_quiz";
}

export interface EligibilityResult {
  eligible: boolean;
  pending: PendingItem[];
  /** Melhor nota aprovada da avaliação final (privada). */
  finalScore: number | null;
}

export function evaluateEligibility(input: EligibilityInput): EligibilityResult {
  const pending: PendingItem[] = [];
  const add = (code: PendingCode, message: string, group?: PendingItem["group"]) =>
    pending.push(group ? { code, message, group } : { code, message });

  if (!input.config.enabled || !input.config.workloadMinutes || input.config.workloadMinutes <= 0) {
    add("not_available", "O certificado deste curso ainda não está disponível.");
  }

  const hasEnrollment = input.enrollments.some((item) =>
    input.allowExpiredEnrollment ? item.status === "active" : enrollmentGrantsAccess(item, input.nowMs),
  );
  if (!hasEnrollment) add("enrollment", "É preciso ter uma matrícula ativa e dentro do prazo.");

  const completed = new Set(input.completedLessonCodes);
  const total = input.requiredLessonCodes.length;
  const missing = input.requiredLessonCodes.filter((code) => !completed.has(code)).length;
  if (missing > 0 || total === 0) {
    add("lessons", `${missing === 1 ? "Falta 1" : `Faltam ${missing}`} de ${total} aulas.`);
  }

  const published = input.assessments.filter((item) => item.is_published);
  const final = published.find((item) => item.kind === "final");
  if (!final) add("final_unavailable", "A avaliação final ainda não está disponível.");

  for (const item of published) {
    /* A final e o quiz de aula publicado são sempre obrigatórios, mesmo que alguém os marque como opcionais. */
    if (!item.is_required && item.kind === "module_quiz") continue;
    if (item.attempts.some((attempt) => attempt.passed)) continue;
    const label =
      item.kind === "lesson_quiz" && item.lesson_code ? lessonQuizLabel(item.lesson_code, item.title) : item.title;
    add(
      "assessment",
      `Falta aprovação em “${label}” (nota mínima: ${item.passing_score_percent}%).`,
      item.kind === "lesson_quiz" ? "lesson_quiz" : undefined,
    );
  }

  if (!input.studentName?.trim()) add("name", "Preencha seu nome completo no perfil.");

  const scores = final?.attempts.filter((attempt) => attempt.passed).map((attempt) => attempt.score_percent) ?? [];
  return {
    eligible: pending.length === 0,
    pending,
    finalScore: scores.length > 0 ? Math.max(...scores) : null,
  };
}
