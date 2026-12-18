import "server-only";
import { type CertificateConfig, getCertificateConfig, parseCertificateConfig } from "@/lib/certificates/config";
import { getCourses } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CertificateStatus } from "@/types/database";

/* Leitura do painel de certificados. Colunas sempre explícitas: verification_token_hash e pdf_storage_path nunca
   saem daqui. */

export const CERTIFICATES_PAGE_SIZE = 50;
const BUCKET = "certificados";
const SIGNED_URL_SECONDS = 60;
const MAX_QUERY_LENGTH = 80;
export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type ActionResult = { ok: boolean; error?: string; message?: string; warning?: string; newId?: string };

export function adminDatabaseReady(mode: "live" | "demo"): boolean {
  return mode === "live" && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export interface CertificateFilters {
  q: string;
  course: string;
  status: CertificateStatus | "";
  page: number;
}

export function parseCertificateFilters(raw: {
  q?: string;
  curso?: string;
  status?: string;
  pagina?: string;
}): CertificateFilters {
  const page = Number(raw.pagina);
  return {
    q: (raw.q ?? "").trim().slice(0, MAX_QUERY_LENGTH),
    course: getCourses().some((course) => course.slug === raw.curso) ? (raw.curso as string) : "",
    status: raw.status === "issued" || raw.status === "revoked" ? raw.status : "",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

export interface CertificateRow {
  id: string;
  number: string;
  studentName: string;
  courseTitle: string;
  status: CertificateStatus;
  issuedAt: string;
  workloadMinutes: number;
}

export interface CertificateListResult {
  error: string | null;
  rows: CertificateRow[];
  total: number;
}

/* ilike: `%`, `_` e `\` do que foi digitado valem como texto, não como curinga. */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

export async function getAdminCertificates(filters: CertificateFilters): Promise<CertificateListResult> {
  const from = (filters.page - 1) * CERTIFICATES_PAGE_SIZE;
  let query = createSupabaseAdminClient()
    .from("certificates")
    .select("id, certificate_number, student_name_snapshot, course_title_snapshot, status, issued_at, workload_minutes", {
      count: "exact",
    })
    .order("issued_at", { ascending: false })
    .range(from, from + CERTIFICATES_PAGE_SIZE - 1);
  if (filters.course) query = query.eq("course_slug", filters.course);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.q) {
    /* Com dígito e só caracteres de número: busca pelo Nº; senão, pelo nome. */
    const column = /\d/.test(filters.q) && /^[A-Za-z0-9-]+$/.test(filters.q) ? "certificate_number" : "student_name_snapshot";
    query = query.ilike(column, `%${escapeLike(filters.q)}%`);
  }

  const { data, error, count } = await query;
  if (error) {
    console.error(`admin: listar certificados (${error.code})`);
    return { error: "Não foi possível ler os certificados no banco.", rows: [], total: 0 };
  }
  return {
    error: null,
    total: count ?? data.length,
    rows: data.map((row) => ({
      id: row.id,
      number: row.certificate_number,
      studentName: row.student_name_snapshot,
      courseTitle: row.course_title_snapshot,
      status: row.status,
      issuedAt: row.issued_at,
      workloadMinutes: row.workload_minutes,
    })),
  };
}

export interface CertificateHistoryEntry {
  id: number;
  createdAt: string;
  action: string;
  actor: string;
  reason: string | null;
}

export interface CertificateDetail {
  id: string;
  number: string;
  status: CertificateStatus;
  studentName: string;
  studentEmail: string | null;
  accountDeleted: boolean;
  courseTitle: string;
  courseSlug: string;
  instructorName: string;
  contentSummary: string;
  workloadMinutes: number;
  finalScore: number | null;
  issuedAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revocationReason: string | null;
  replacesId: string | null;
  replacedBy: { id: string; number: string } | null;
  history: CertificateHistoryEntry[];
}

const DETAIL_COLUMNS =
  "id, user_id, course_slug, certificate_number, workload_minutes, final_score, status, issued_at, student_name_snapshot, course_title_snapshot, course_content_snapshot, instructor_name_snapshot, replaces_certificate_id, revoked_at, revoked_by, revocation_reason";

export async function getAdminCertificateDetail(
  id: string,
): Promise<{ error: string | null; certificate: CertificateDetail | null }> {
  const failure = (context: string, code: string) => {
    console.error(`admin: ${context} (${code})`);
    return { error: "Não foi possível ler o certificado no banco.", certificate: null };
  };
  const db = createSupabaseAdminClient();
  const row = await db.from("certificates").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (row.error) return failure("ler certificado", row.error.code);
  if (!row.data) return { error: null, certificate: null };
  const cert = row.data;

  const profileIds = [cert.user_id, cert.revoked_by].filter((value): value is string => Boolean(value));
  const [profiles, history, successor] = await Promise.all([
    profileIds.length
      ? db.from("profiles").select("id, email").in("id", profileIds)
      : Promise.resolve({ data: [], error: null }),
    db
      .from("admin_audit_logs")
      .select("id, created_at, action, admin_email, metadata")
      .eq("target_type", "certificate")
      .eq("target_id", id)
      .order("created_at", { ascending: false }),
    db.from("certificates").select("id, certificate_number").eq("replaces_certificate_id", id).maybeSingle(),
  ]);
  if (profiles.error) return failure("ler perfis do certificado", profiles.error.code);
  if (history.error) return failure("ler histórico do certificado", history.error.code);
  if (successor.error) return failure("ler certificado substituto", successor.error.code);

  const emailOf = (userId: string | null) => profiles.data.find((profile) => profile.id === userId)?.email ?? null;
  return {
    error: null,
    certificate: {
      id: cert.id,
      number: cert.certificate_number,
      status: cert.status,
      studentName: cert.student_name_snapshot,
      studentEmail: emailOf(cert.user_id),
      accountDeleted: cert.user_id === null,
      courseTitle: cert.course_title_snapshot,
      courseSlug: cert.course_slug,
      instructorName: cert.instructor_name_snapshot,
      contentSummary: cert.course_content_snapshot,
      workloadMinutes: cert.workload_minutes,
      finalScore: cert.final_score,
      issuedAt: cert.issued_at,
      revokedAt: cert.revoked_at,
      revokedBy: cert.revoked_by ? (emailOf(cert.revoked_by) ?? "conta removida") : null,
      revocationReason: cert.revocation_reason,
      replacesId: cert.replaces_certificate_id,
      replacedBy: successor.data ? { id: successor.data.id, number: successor.data.certificate_number } : null,
      history: history.data.map((entry) => {
        const metadata = entry.metadata;
        const reason =
          metadata && typeof metadata === "object" && !Array.isArray(metadata) && typeof metadata.reason === "string"
            ? metadata.reason
            : null;
        return {
          id: entry.id,
          createdAt: entry.created_at,
          action: entry.action,
          actor: entry.admin_email ?? "sistema",
          reason,
        };
      }),
    },
  };
}

/** URL assinada de 60 s, para qualquer status (o admin também confere certificados revogados). */
export async function getAdminCertificatePdfUrl(id: string): Promise<{ url: string } | { error: "not-found" | "unavailable" }> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("certificates").select("pdf_storage_path").eq("id", id).maybeSingle();
  if (error) {
    console.error(`admin: ler caminho do PDF ${id} (${error.code})`);
    return { error: "unavailable" };
  }
  if (!data) return { error: "not-found" };
  const signed = await db.storage.from(BUCKET).createSignedUrl(data.pdf_storage_path, SIGNED_URL_SECONDS);
  if (signed.error || !signed.data) {
    console.error(`admin: assinar PDF ${id}: ${signed.error?.message ?? "sem URL"}`);
    return { error: "unavailable" };
  }
  return { url: signed.data.signedUrl };
}

export interface WorkloadInputs {
  videoSeconds: number;
  lessonsWithDuration: number;
  lessonsTotal: number;
  /** estimated_minutes das avaliações publicadas e obrigatórias (nulo = não informado). */
  assessmentMinutes: Array<number | null>;
}

export interface CourseCertificateSettings {
  courseSlug: string;
  courseTitle: string;
  config: CertificateConfig;
  /** Nulo quando o banco não foi lido (demonstração ou falha): a soma sugerida não é mostrada. */
  workloadInputs: WorkloadInputs | null;
  error: string | null;
}

export async function getCertificateSettingsOverview(live: boolean): Promise<CourseCertificateSettings[]> {
  return Promise.all(
    getCourses().map(async (course): Promise<CourseCertificateSettings> => {
      const base = { courseSlug: course.slug, courseTitle: course.title };
      if (!live) return { ...base, config: parseCertificateConfig(course.slug, null), workloadInputs: null, error: null };
      try {
        const db = createSupabaseAdminClient();
        const lessonCodes = course.modules.flatMap((item) => item.lessons.map((lesson) => lesson.code));
        const [config, videos, assessments] = await Promise.all([
          getCertificateConfig(course.slug),
          db.from("lesson_videos").select("lesson_code, duration_seconds").eq("course_slug", course.slug),
          db
            .from("assessments")
            .select("estimated_minutes")
            .eq("course_slug", course.slug)
            .eq("is_published", true)
            .eq("is_required", true),
        ]);
        if (videos.error || assessments.error || !videos.data || !assessments.data) {
          throw new Error((videos.error ?? assessments.error)?.code ?? "sem dados");
        }
        const durations = videos.data.filter(
          (video) => lessonCodes.includes(video.lesson_code) && typeof video.duration_seconds === "number",
        );
        return {
          ...base,
          config,
          error: null,
          workloadInputs: {
            videoSeconds: durations.reduce((sum, video) => sum + (video.duration_seconds ?? 0), 0),
            lessonsWithDuration: durations.length,
            lessonsTotal: lessonCodes.length,
            assessmentMinutes: assessments.data.map((item) => item.estimated_minutes),
          },
        };
      } catch (error) {
        console.error(`admin: configuração do certificado (${error instanceof Error ? error.message : "erro"})`);
        return {
          ...base,
          config: parseCertificateConfig(course.slug, null),
          workloadInputs: null,
          error: "Não foi possível ler a configuração do certificado. Não edite até recarregar a página.",
        };
      }
    }),
  );
}
