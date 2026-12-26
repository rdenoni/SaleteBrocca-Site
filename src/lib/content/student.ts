import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { loginPathWithNext } from "@/lib/auth-paths";
import { isAuthOutage } from "@/lib/supabase/auth-outage";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { EnrollmentStatus } from "@/types/database";
import type { Course, CourseProgress, LessonRef, LessonStatus } from "@/types/content";
import { getCourse, getCourses } from "./courses";
import { enrollmentGrantsAccess } from "./enrollment-access";

export { enrollmentGrantsAccess };

/* Dois modos, decididos por `isSupabaseConfigured()`:
   - sem Supabase (deploy atual e testes): demonstração, com o progresso de EXEMPLO abaixo e o aviso na tela;
   - com Supabase: login real. Cursos = matrículas ativas do aluno; progresso = linhas de `lesson_progress`.
   As funções de progresso são puras (recebem o `ProgressByCourse` já carregado): a tela carrega uma vez por
   requisição com `getStudentProgress()` e passa adiante, em vez de consultar o banco aula por aula. */

/** Demonstração: Supabase não configurado. */
export function isDemoMode(): boolean {
  return !isSupabaseConfigured();
}

export interface StudentCourseProgress {
  /** Códigos das aulas concluídas (ex.: "M01_A02"). */
  completed: readonly string[];
  /** Aula em andamento (só na demonstração; com login real a próxima aula é a primeira não concluída). */
  current?: string;
  /** Datas de conclusão (ISO), para o resumo de atividade do painel; ausente na demonstração. */
  completedAt?: readonly string[];
}

export type ProgressByCourse = Readonly<Record<string, StudentCourseProgress>>;

const DEMO_PROGRESS: ProgressByCourse = {
  "dificuldades-na-aprendizagem": { completed: ["M00_A01", "M00_A02", "M01_A01"], current: "M01_A02" },
};

export const ENROLLMENT_STATUS_LABEL: Readonly<Record<EnrollmentStatus, string>> = {
  active: "Ativa",
  refunded: "Reembolsada",
  chargeback: "Estornada",
  canceled: "Cancelada",
};

export interface StudentSession {
  userId: string;
  email: string | undefined;
  /** Nome vindo de user_metadata (full_name / name / display_name), quando cadastrado. */
  name: string | undefined;
}

/** Aluno autenticado desta requisição (confere no Auth com `getUser`: sessão encerrada não passa); null sem login ou sem Supabase. */
export const getStudentSession = cache(async (): Promise<StudentSession | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  /* getClaims só confere a assinatura e aceitaria o token de uma sessão já encerrada até ele vencer. */
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (isAuthOutage(error)) throw new Error(`Falha ao conferir a sessão: ${error?.message}`);
  if (!user) return null;
  const meta: Record<string, unknown> = user.user_metadata ?? {};
  const name =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.display_name === "string" && meta.display_name.trim()) ||
    undefined;
  return {
    userId: user.id,
    email: user.email,
    name,
  };
});

/** Exige login no modo real (o proxy é só a primeira barreira). Na demonstração devolve null e não redireciona. */
export async function requireStudentSession(returnTo: string): Promise<StudentSession | null> {
  if (!isSupabaseConfigured()) return null;
  const session = await getStudentSession();
  if (!session) redirect(loginPathWithNext(returnTo));
  return session;
}

export interface EnrollmentSummary {
  courseSlug: string;
  courseTitle: string;
  status: EnrollmentStatus;
  createdAt: string;
  /** Fim do acesso (ISO) ou null quando a matrícula não vence. */
  expiresAt: string | null;
}

/** Matrículas do aluno (qualquer status), da mais recente para a mais antiga. O RLS já limita às linhas dele. */
export const getEnrollments = cache(async (): Promise<readonly EnrollmentSummary[]> => {
  const session = await getStudentSession();
  if (!session) return [];
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select("course_slug, status, created_at, expires_at")
    .eq("user_id", session.userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Falha ao carregar as matrículas: ${error.message}`);
  return data.map((row) => ({
    courseSlug: row.course_slug,
    courseTitle: getCourse(row.course_slug)?.title ?? row.course_slug,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? null,
  }));
});

/** Progresso do aluno em todos os cursos, carregado uma vez por requisição. */
export const getStudentProgress = cache(async (): Promise<ProgressByCourse> => {
  if (isDemoMode()) return DEMO_PROGRESS;
  const session = await getStudentSession();
  if (!session) return {};
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lesson_progress")
    .select("course_slug, lesson_code, completed_at")
    .eq("user_id", session.userId);
  if (error) throw new Error(`Falha ao carregar o progresso: ${error.message}`);
  const byCourse = new Map<string, { completed: string[]; completedAt: string[] }>();
  for (const row of data) {
    const entry = byCourse.get(row.course_slug) ?? { completed: [], completedAt: [] };
    byCourse.set(row.course_slug, {
      completed: [...entry.completed, row.lesson_code],
      completedAt: [...entry.completedAt, row.completed_at],
    });
  }
  return Object.fromEntries(byCourse);
});

/** Anotação do aluno numa aula: "" quando não há. null quando a leitura falha: a tela não deixa editar, porque o
    salvamento automático gravaria o campo vazio por cima da anotação real. */
export async function getLessonNote(courseSlug: string, lessonCode: string): Promise<string | null> {
  if (isDemoMode()) return "";
  const session = await getStudentSession();
  if (!session) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("lesson_notes")
    .select("body")
    .eq("user_id", session.userId)
    .eq("course_slug", courseSlug)
    .eq("lesson_code", lessonCode)
    .maybeSingle();
  if (error) {
    console.error(`Falha ao carregar a anotação: ${error.message}`);
    return null;
  }
  return data?.body ?? "";
}

export function lessonSlug(code: string): string {
  return code.toLowerCase().replace(/_/g, "-");
}

export function getLessonRefs(course: Course): readonly LessonRef[] {
  return course.modules.flatMap((module) =>
    module.lessons.map((lesson, index) => ({
      slug: lessonSlug(lesson.code),
      code: lesson.code,
      title: lesson.title,
      moduleNumber: module.number,
      moduleTitle: module.title,
      moduleSummary: module.summary,
      numberInModule: index + 1,
    })),
  );
}

export interface LessonLocation {
  lesson: LessonRef;
  previous?: LessonRef;
  next?: LessonRef;
}

export function findLesson(course: Course, slug: string): LessonLocation | undefined {
  const lessons = getLessonRefs(course);
  const index = lessons.findIndex((lesson) => lesson.slug === slug);
  if (index === -1) return undefined;
  return { lesson: lessons[index], previous: lessons[index - 1], next: lessons[index + 1] };
}

export function getLessonStatus(courseSlug: string, code: string, progress: ProgressByCourse): LessonStatus {
  const courseProgress = progress[courseSlug];
  if (!courseProgress) return "not-started";
  if (courseProgress.completed.includes(code)) return "completed";
  return courseProgress.current === code ? "in-progress" : "not-started";
}

export function getCourseProgress(course: Course, progress: ProgressByCourse): CourseProgress {
  const lessons = getLessonRefs(course);
  const courseProgress = progress[course.slug];
  const completed = lessons.filter((lesson) => courseProgress?.completed.includes(lesson.code)).length;
  const total = lessons.length;
  const finished = total > 0 && completed === total;
  /* Retoma a aula em andamento; sem ela, a primeira ainda não concluída. Curso concluído: nenhuma. */
  const current = finished
    ? undefined
    : (lessons.find((lesson) => lesson.code === courseProgress?.current) ??
      lessons.find((lesson) => !courseProgress?.completed.includes(lesson.code)));
  return {
    completed,
    total,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    current,
  };
}

export function lessonHref(courseSlug: string, lesson: LessonRef): string {
  return `/area-do-aluno/cursos/${courseSlug}/aulas/${lesson.slug}`;
}

/** Slugs dos cursos com matrícula ativa e dentro do prazo do aluno logado. */
const getActiveCourseSlugs = cache(async (): Promise<readonly string[]> => {
  const enrollments = await getEnrollments();
  return [...new Set(enrollments.filter((item) => enrollmentGrantsAccess(item)).map((item) => item.courseSlug))];
});

/** Cursos do aluno: na demonstração, o catálogo; com login, só os de matrícula ativa (e que existem no catálogo). */
export async function getEnrolledCourses(): Promise<readonly Course[]> {
  if (isDemoMode()) return getCourses();
  const slugs = await getActiveCourseSlugs();
  return slugs.flatMap((slug) => getCourse(slug) ?? []);
}

export async function getEnrolledCourse(slug: string): Promise<Course | undefined> {
  if (isDemoMode()) return getCourse(slug);
  const slugs = await getActiveCourseSlugs();
  return slugs.includes(slug) ? getCourse(slug) : undefined;
}

export { getLessonMaterials, getMaterial, getMaterials } from "./materials";
