"use server";

import { revalidatePath } from "next/cache";
import { parseAssessmentForm, parseQuestionForm, type ActionResult } from "@/lib/admin/assessments";
import { logAdminAction, requireAdmin, type AdminSession } from "@/lib/admin/auth";
import { findLessonModule } from "@/lib/assessments/lesson-quiz";
import { getCourse } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

const PATH = "/admin/avaliacoes";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const refuse = (error: string): ActionResult => ({ ok: false, error });
const GONE = "Esse item não existe mais. Recarregue a página.";

function dbFailure(context: string, error: { code: string }): ActionResult {
  console.error(`admin: ${context} (${error.code})`);
  if (error.code === "23514") return refuse("O banco recusou um valor inválido. Nada foi salvo.");
  return refuse("Não foi possível gravar no banco. Nada foi salvo; tente de novo.");
}

async function begin() {
  const session = await requireAdmin(PATH);
  const live = session.mode === "live" && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  return { session, admin: live ? createSupabaseAdminClient() : null };
}

const DEMO = "Modo demonstração: conecte o Supabase para salvar. Nada foi gravado.";

async function done(
  session: AdminSession,
  action: string,
  targetType: "assessments" | "assessment_questions",
  targetId: string,
  metadata?: Json,
): Promise<ActionResult> {
  await logAdminAction({ session, action, targetType, targetId, metadata });
  revalidatePath(PATH);
  return { ok: true };
}

/* Com lessonCode: quiz da aula (o módulo vem do catálogo, nunca do cliente). Sem ele, moduleNumber null = avaliação final. */
export async function createAssessmentAction(
  courseSlug: string,
  moduleNumber: number | null,
  lessonCode: string | null = null,
): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);

  const course = getCourse(String(courseSlug));
  if (!course) return refuse("Curso fora do catálogo.");
  const lessonModule = lessonCode === null ? undefined : findLessonModule(course, String(lessonCode));
  if (lessonCode !== null && !lessonModule) return refuse("Aula fora do catálogo.");
  const courseModule = lessonModule?.module ?? course.modules.find((item) => item.number === moduleNumber);
  if (!lessonModule && moduleNumber !== null && !courseModule) return refuse("Curso ou módulo fora do catálogo.");

  const kind = lessonModule ? "lesson_quiz" : courseModule ? "module_quiz" : "final";
  const { data, error } = await admin
    .from("assessments")
    .insert({
      course_slug: course.slug,
      kind,
      module_number: courseModule?.number ?? null,
      lesson_code: lessonModule?.lesson.code ?? null,
      /* Quiz de aula: só o título da aula, porque o aluno e as pendências já mostram "Quiz da aula 1.2 — ...". */
      title: lessonModule
        ? lessonModule.lesson.title
        : courseModule
          ? `Quiz — Módulo ${courseModule.number}: ${courseModule.title}`
          : "Avaliação final — caso prático",
      passing_score_percent: 70,
      max_attempts: null,
      is_required: true,
      is_published: false,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return refuse("Essa avaliação já existe. Recarregue a página.");
    return dbFailure("criar avaliação", error);
  }

  return done(session, "assessment.created", "assessments", data.id, {
    course_slug: course.slug,
    kind,
    module_number: courseModule?.number ?? null,
    lesson_code: lessonModule?.lesson.code ?? null,
  });
}

export async function updateAssessmentAction(id: string, formData: FormData): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);
  if (!UUID.test(id)) return refuse(GONE);

  const parsed = parseAssessmentForm(formData);
  if (!parsed.ok) return refuse(parsed.error);

  const current = await admin.from("assessments").select("is_published, kind").eq("id", id).maybeSingle();
  if (current.error) return dbFailure("ler avaliação", current.error);
  if (!current.data) return refuse(GONE);

  if (parsed.value.is_published) {
    const questions = await admin
      .from("assessment_questions")
      .select("id", { count: "exact", head: true })
      .eq("assessment_id", id);
    if (questions.error) return dbFailure("contar perguntas", questions.error);
    if (!questions.count) return refuse("Cadastre pelo menos uma pergunta antes de publicar. Nada foi salvo.");
  }

  /* Quiz de aula publicado é sempre obrigatório (o formulário nem mostra o campo): nunca grava false. */
  const values = current.data.kind === "lesson_quiz" ? { ...parsed.value, is_required: true } : parsed.value;
  const { data, error } = await admin.from("assessments").update(values).eq("id", id).select("id");
  if (error) return dbFailure("salvar avaliação", error);
  if (!data.length) return refuse(GONE);

  if (current.data.is_published !== parsed.value.is_published) {
    const action = parsed.value.is_published ? "assessment.published" : "assessment.unpublished";
    await logAdminAction({ session, action, targetType: "assessments", targetId: id });
  }
  return done(session, "assessment.updated", "assessments", id);
}

export async function deleteAssessmentAction(id: string): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);
  if (!UUID.test(id)) return refuse(GONE);

  const HAS_ATTEMPTS = "Há tentativas de alunos: a avaliação não pode ser excluída. Desmarque “Publicada” e salve.";
  const attempts = await admin
    .from("assessment_attempts")
    .select("id", { count: "exact", head: true })
    .eq("assessment_id", id);
  if (attempts.error) return dbFailure("contar tentativas", attempts.error);
  if (attempts.count) return refuse(HAS_ATTEMPTS);

  const { data, error } = await admin.from("assessments").delete().eq("id", id).select("id");
  if (error) return error.code === "23503" ? refuse(HAS_ATTEMPTS) : dbFailure("excluir avaliação", error);
  if (!data.length) return refuse(GONE);

  return done(session, "assessment.deleted", "assessments", id);
}

export async function createQuestionAction(assessmentId: string, formData: FormData): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);
  if (!UUID.test(assessmentId)) return refuse(GONE);

  const parsed = parseQuestionForm(formData);
  if (!parsed.ok) return refuse(parsed.error);

  const parent = await admin.from("assessments").select("id").eq("id", assessmentId).maybeSingle();
  if (parent.error) return dbFailure("ler avaliação", parent.error);
  if (!parent.data) return refuse(GONE);

  const last = await admin
    .from("assessment_questions")
    .select("position")
    .eq("assessment_id", assessmentId)
    .order("position", { ascending: false })
    .limit(1);
  if (last.error) return dbFailure("ler posição", last.error);

  const { data, error } = await admin
    .from("assessment_questions")
    .insert({ ...parsed.value, assessment_id: assessmentId, position: (last.data[0]?.position ?? -1) + 1 })
    .select("id")
    .single();
  if (error) return dbFailure("criar pergunta", error);

  return done(session, "assessment_question.created", "assessment_questions", data.id, {
    assessment_id: assessmentId,
  });
}

export async function updateQuestionAction(id: string, formData: FormData): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);
  if (!UUID.test(id)) return refuse(GONE);

  const parsed = parseQuestionForm(formData);
  if (!parsed.ok) return refuse(parsed.error);

  const { data, error } = await admin.from("assessment_questions").update(parsed.value).eq("id", id).select("id");
  if (error) return dbFailure("salvar pergunta", error);
  if (!data.length) return refuse(GONE);

  return done(session, "assessment_question.updated", "assessment_questions", id);
}

export async function deleteQuestionAction(id: string): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);
  if (!UUID.test(id)) return refuse(GONE);

  const question = await admin.from("assessment_questions").select("assessment_id").eq("id", id).maybeSingle();
  if (question.error) return dbFailure("ler pergunta", question.error);
  if (!question.data) return refuse(GONE);
  const assessmentId = question.data.assessment_id;

  const [parent, siblings] = await Promise.all([
    admin.from("assessments").select("is_published").eq("id", assessmentId).maybeSingle(),
    admin.from("assessment_questions").select("id", { count: "exact", head: true }).eq("assessment_id", assessmentId),
  ]);
  if (parent.error) return dbFailure("ler avaliação", parent.error);
  if (siblings.error) return dbFailure("contar perguntas", siblings.error);
  /* Publicada sem pergunta seria impossível de passar e travaria os certificados. */
  if (parent.data?.is_published && (siblings.count ?? 0) <= 1) {
    return refuse("Esta é a única pergunta de uma avaliação publicada. Despublique a avaliação antes de excluí-la.");
  }

  const { data, error } = await admin.from("assessment_questions").delete().eq("id", id).select("id");
  if (error) return dbFailure("excluir pergunta", error);
  if (!data.length) return refuse(GONE);

  return done(session, "assessment_question.deleted", "assessment_questions", id, { assessment_id: assessmentId });
}

export async function moveQuestionAction(id: string, direction: "up" | "down"): Promise<ActionResult> {
  const { session, admin } = await begin();
  if (!admin) return refuse(DEMO);
  if (!UUID.test(id) || (direction !== "up" && direction !== "down")) return refuse(GONE);

  const question = await admin.from("assessment_questions").select("assessment_id").eq("id", id).maybeSingle();
  if (question.error) return dbFailure("ler pergunta", question.error);
  if (!question.data) return refuse(GONE);

  const list = await admin
    .from("assessment_questions")
    .select("id, position")
    .eq("assessment_id", question.data.assessment_id)
    .order("position")
    .order("created_at");
  if (list.error) return dbFailure("ler perguntas", list.error);

  const order = [...list.data];
  const from = order.findIndex((item) => item.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || !order[to]) return refuse("A pergunta já está nessa ponta da lista. Recarregue a página.");
  [order[from], order[to]] = [order[to], order[from]];

  /* Renumera 0..n-1 (conserta posições repetidas). shortcut: não é uma transação; se falhar no meio, mover de novo
     renumera tudo. Criar função no banco se isso incomodar. */
  const results = await Promise.all(
    order.flatMap((item, position) =>
      item.position === position ? [] : [admin.from("assessment_questions").update({ position }).eq("id", item.id)],
    ),
  );
  const failed = results.find((result) => result.error)?.error;
  if (failed) {
    console.error(`admin: reordenar perguntas (${failed.code})`);
    revalidatePath(PATH);
    return refuse("A nova ordem não foi salva por completo. Confira a lista e tente de novo.");
  }

  return done(session, "assessment_question.reordered", "assessment_questions", id, {
    assessment_id: question.data.assessment_id,
  });
}
