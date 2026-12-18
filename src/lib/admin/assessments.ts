import "server-only";
import { getCourses } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { AssessmentKind, AssessmentOption } from "@/types/database";

export type ActionResult = { ok: boolean; error?: string };

export interface AdminQuestion {
  id: string;
  prompt: string;
  options: AssessmentOption[];
  correctOptionId: string;
}

export interface AdminAssessment {
  id: string;
  courseSlug: string;
  kind: AssessmentKind;
  moduleNumber: number | null;
  /** Só em quiz de aula (ex.: M01_A02). */
  lessonCode: string | null;
  title: string;
  instructions: string;
  passingScorePercent: number;
  maxAttempts: number | null;
  estimatedMinutes: number | null;
  isRequired: boolean;
  isPublished: boolean;
  questions: AdminQuestion[];
  attemptCount: number;
  passedStudentCount: number;
}

export interface AdminAssessmentsSnapshot {
  mode: "live" | "demo";
  /* Preenchido quando a leitura falhou: a tela não pode mostrar "não criada" sem ter lido o banco. */
  error: string | null;
  assessments: AdminAssessment[];
}

const OPTION_IDS = ["a", "b", "c", "d", "e", "f"] as const;
const SMALLINT_MAX = 32767;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

/* Inteiro entre 1 e max; vazio vira null; qualquer outra coisa é inválida (undefined). */
function positiveInt(raw: string, max = SMALLINT_MAX): number | null | undefined {
  if (!raw) return null;
  const value = Number(raw);
  return /^\d+$/.test(raw) && value >= 1 && value <= max ? value : undefined;
}

export function parseAssessmentForm(formData: FormData): Parsed<{
  title: string;
  instructions: string;
  passing_score_percent: number;
  max_attempts: number | null;
  estimated_minutes: number | null;
  is_required: boolean;
  is_published: boolean;
}> {
  const title = text(formData, "title");
  const passing = positiveInt(text(formData, "passingScorePercent"), 100);
  const maxAttempts = positiveInt(text(formData, "maxAttempts"));
  const minutes = positiveInt(text(formData, "estimatedMinutes"));

  if (!title) return { ok: false, error: "Informe o título." };
  if (!passing) return { ok: false, error: "A nota mínima deve ser um número inteiro de 1 a 100." };
  if (maxAttempts === undefined) {
    return { ok: false, error: "Tentativas: deixe vazio (ilimitadas) ou informe um número inteiro maior que zero." };
  }
  if (minutes === undefined) {
    return { ok: false, error: "Tempo estimado: deixe vazio ou informe minutos inteiros maiores que zero." };
  }

  return {
    ok: true,
    value: {
      title,
      instructions: text(formData, "instructions"),
      passing_score_percent: passing,
      max_attempts: maxAttempts,
      estimated_minutes: minutes,
      is_required: formData.get("isRequired") === "on",
      is_published: formData.get("isPublished") === "on",
    },
  };
}

/* Campos option_0..option_5 e correct (índice). Não pula letras: assim o id da alternativa marcada nunca muda sozinho. */
export function parseQuestionForm(formData: FormData): Parsed<{
  prompt: string;
  options: AssessmentOption[];
  correct_option_id: string;
}> {
  const prompt = text(formData, "prompt");
  const texts = OPTION_IDS.map((_, index) => text(formData, `option_${index}`));
  const count = texts.findLastIndex(Boolean) + 1;
  const correct = text(formData, "correct");

  if (!prompt) return { ok: false, error: "Escreva o enunciado da pergunta." };
  if (count < 2) return { ok: false, error: "Preencha pelo menos 2 alternativas." };
  if (texts.slice(0, count).some((option) => !option)) {
    return { ok: false, error: "Preencha as alternativas em sequência, sem deixar nenhuma em branco no meio." };
  }
  if (!/^[0-5]$/.test(correct) || Number(correct) >= count) {
    return { ok: false, error: "Marque qual alternativa preenchida é a correta." };
  }

  return {
    ok: true,
    value: {
      prompt,
      options: texts.slice(0, count).map((option, index) => ({ id: OPTION_IDS[index], text: option })),
      correct_option_id: OPTION_IDS[Number(correct)],
    },
  };
}

export async function getAdminAssessmentsSnapshot(): Promise<AdminAssessmentsSnapshot> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return { mode: "demo", error: null, assessments: [] };
  }

  const failed = (code: string): AdminAssessmentsSnapshot => {
    console.error(`admin: falha ao ler avaliações (${code})`);
    return { mode: "live", error: "Não foi possível ler as avaliações do banco. Recarregue a página.", assessments: [] };
  };

  const admin = createSupabaseAdminClient();
  const { data: rows, error } = await admin
    .from("assessments")
    .select("*")
    .in(
      "course_slug",
      getCourses().map((course) => course.slug),
    );
  if (error) return failed(error.code);
  if (!rows.length) return { mode: "live", error: null, assessments: [] };

  const ids = rows.map((row) => row.id);
  const questions = await admin
    .from("assessment_questions")
    .select("*")
    .in("assessment_id", ids)
    .order("position")
    .order("created_at");
  if (questions.error) return failed(questions.error.code);

  /* shortcut: a contagem de aprovados lê no máximo 1000 tentativas aprovadas por avaliação (teto do Supabase);
     paginar ou criar uma função no banco quando a escola passar disso. */
  const stats = await Promise.all(
    ids.map((id) =>
      Promise.all([
        admin.from("assessment_attempts").select("id", { count: "exact", head: true }).eq("assessment_id", id),
        admin.from("assessment_attempts").select("user_id").eq("assessment_id", id).eq("passed", true),
      ]),
    ),
  );
  const statsError = stats.flat().find((result) => result.error)?.error;
  if (statsError) return failed(statsError.code);

  return {
    mode: "live",
    error: null,
    assessments: rows.map((row, index) => ({
      id: row.id,
      courseSlug: row.course_slug,
      kind: row.kind,
      moduleNumber: row.module_number,
      lessonCode: row.lesson_code,
      title: row.title,
      instructions: row.instructions,
      passingScorePercent: row.passing_score_percent,
      maxAttempts: row.max_attempts,
      estimatedMinutes: row.estimated_minutes,
      isRequired: row.is_required,
      isPublished: row.is_published,
      questions: questions.data
        .filter((question) => question.assessment_id === row.id)
        .map((question) => ({
          id: question.id,
          prompt: question.prompt,
          options: question.options,
          correctOptionId: question.correct_option_id,
        })),
      attemptCount: stats[index][0].count ?? 0,
      passedStudentCount: new Set((stats[index][1].data ?? []).map((attempt) => attempt.user_id)).size,
    })),
  };
}
