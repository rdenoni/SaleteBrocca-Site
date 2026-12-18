import "server-only";
import { getStudentSession } from "@/lib/content/student";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AssessmentKind, AssessmentOption } from "@/types/database";
import { isUuid, summarizeAttempts, type AttemptSummary } from "./grading";

/* Leitura do lado do aluno, sempre com o cliente dele: o RLS limita a avaliações publicadas de curso com matrícula
   ativa e às próprias tentativas. Colunas listadas uma a uma: o banco não dá ao aluno o gabarito nem o user_id das
   tentativas (nem para filtrar). Sem sessão (inclui a demonstração), não há avaliação. */

const ASSESSMENT_COLUMNS =
  "id, course_slug, kind, module_number, lesson_code, title, instructions, passing_score_percent, max_attempts";

export interface StudentAssessment {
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
  summary: AttemptSummary;
}

export interface StudentQuestion {
  id: string;
  prompt: string;
  options: AssessmentOption[];
}

interface AssessmentRow {
  id: string;
  course_slug: string;
  kind: AssessmentKind;
  module_number: number | null;
  lesson_code: string | null;
  title: string;
  instructions: string;
  passing_score_percent: number;
  max_attempts: number | null;
}

async function withSummaries(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  rows: readonly AssessmentRow[],
): Promise<StudentAssessment[]> {
  if (rows.length === 0) return [];
  const { data, error } = await supabase
    .from("assessment_attempts")
    .select("assessment_id, score_percent, passed")
    .in(
      "assessment_id",
      rows.map((row) => row.id),
    );
  if (error) throw new Error(`Falha ao carregar as tentativas: ${error.message}`);
  return rows.map((row) => ({
    id: row.id,
    courseSlug: row.course_slug,
    kind: row.kind,
    moduleNumber: row.module_number,
    lessonCode: row.lesson_code,
    title: row.title,
    instructions: row.instructions,
    passingScorePercent: row.passing_score_percent,
    maxAttempts: row.max_attempts,
    summary: summarizeAttempts(
      data.filter((attempt) => attempt.assessment_id === row.id),
      row.max_attempts,
    ),
  }));
}

/** Avaliações publicadas do curso: pela ordem dos módulos (em cada módulo, as aulas), a final por último.
    Sem sessão (demonstração): lista vazia. Falha na leitura: null, para a tela avisar o aluno em vez de dizer que não
    há avaliação; quem chama não deixa a página cair por isso. */
export async function listCourseAssessments(courseSlug: string): Promise<readonly StudentAssessment[] | null> {
  if (!(await getStudentSession())) return [];
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("assessments")
      .select(ASSESSMENT_COLUMNS)
      .eq("course_slug", courseSlug)
      .order("module_number", { nullsFirst: false })
      .order("lesson_code", { nullsFirst: false });
    if (error) throw new Error(error.message);
    return await withSummaries(supabase, data);
  } catch (error) {
    console.error(`Falha ao carregar as avaliações: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

/** Uma avaliação visível ao aluno, com as perguntas (sem gabarito); null quando não existe para ele. */
export async function getStudentAssessment(
  assessmentId: string,
): Promise<{ assessment: StudentAssessment; questions: readonly StudentQuestion[] } | null> {
  if (!isUuid(assessmentId) || !(await getStudentSession())) return null;
  const supabase = await createSupabaseServerClient();
  const { data: row, error } = await supabase
    .from("assessments")
    .select(ASSESSMENT_COLUMNS)
    .eq("id", assessmentId)
    .maybeSingle();
  if (error) throw new Error(`Falha ao carregar a avaliação: ${error.message}`);
  if (!row) return null;

  const [[assessment], questions] = await Promise.all([
    withSummaries(supabase, [row]),
    supabase
      .from("assessment_questions")
      .select("id, assessment_id, position, prompt, options")
      .eq("assessment_id", row.id)
      .order("position")
      .order("id"),
  ]);
  if (questions.error) throw new Error(`Falha ao carregar as perguntas: ${questions.error.message}`);
  return {
    assessment,
    questions: questions.data.map(({ id, prompt, options }) => ({ id, prompt, options })),
  };
}

/** Quiz publicado da aula (com as perguntas, sem gabarito); null se a aula não tem quiz ou se a leitura falhar:
    a aula nunca cai por causa do quiz. */
export async function getLessonQuiz(
  courseSlug: string,
  lessonCode: string,
): Promise<{ assessment: StudentAssessment; questions: readonly StudentQuestion[] } | null> {
  if (!(await getStudentSession())) return null;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("assessments")
      .select("id")
      .eq("course_slug", courseSlug)
      .eq("kind", "lesson_quiz")
      .eq("lesson_code", lessonCode)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? await getStudentAssessment(data.id) : null;
  } catch (error) {
    console.error(`Falha ao carregar o quiz da aula: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}
