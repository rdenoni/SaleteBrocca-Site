import "server-only";

import { randomUUID } from "node:crypto";
import { getCourse } from "@/lib/content/courses";
import { absoluteUrl } from "@/lib/site-url";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Course } from "@/types/content";
import type { Database, Json } from "@/types/database";
import { type CertificateConfig, getCertificateConfig } from "./config";
import { evaluateEligibility, type EligibilityResult, type PendingItem } from "./eligibility";
import { renderCertificatePdf } from "./pdf";
import { generateVerificationToken, hashVerificationToken } from "./token";

/* Emissão: só no servidor, tudo lido do banco. A linha só existe quando o PDF já está no Storage. */

const BUCKET = "certificados";
const SIGNED_URL_SECONDS = 60;
const STUDENT_COLUMNS =
  "id, certificate_number, status, issued_at, workload_minutes, student_name_snapshot, course_title_snapshot";
const GENERIC_ERROR = "Não foi possível emitir o certificado agora. Tente novamente em instantes.";

type Db = ReturnType<typeof createSupabaseAdminClient>;

/** O que o aluno pode ver (nunca hash, caminho do PDF ou nota). */
export type StudentCertificate = Pick<
  Database["public"]["Tables"]["certificates"]["Row"],
  | "id"
  | "certificate_number"
  | "status"
  | "issued_at"
  | "workload_minutes"
  | "student_name_snapshot"
  | "course_title_snapshot"
>;

export type EnsureCertificateResult =
  | { status: "issued"; certificate: StudentCertificate; warning?: string }
  | { status: "pending"; pending: PendingItem[] }
  /* revoked: revogado pela administração; só ela reemite. */
  | { status: "unavailable"; reason: "not_configured" | "unknown_course" | "revoked" }
  | { status: "error"; message: string };

export type CertificateActor = { id: string; email: string } | "system";

export function certificatesConfigured(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/** Falso quando o registro falha: quem chama decide se avisa a pessoa. */
export async function writeCertificateAudit(
  db: Db,
  action: "certificate.issued" | "certificate.revoked" | "certificate.reissued",
  actor: CertificateActor,
  certificateId: string,
  metadata: Json,
): Promise<boolean> {
  try {
    const { error } = await db.from("admin_audit_logs").insert({
      admin_id: actor === "system" ? null : actor.id,
      admin_email: actor === "system" ? "sistema" : actor.email,
      action,
      target_type: "certificate",
      target_id: certificateId,
      metadata,
    });
    if (error) console.error(`certificados: falha ao auditar ${action} de ${certificateId} (${error.code})`);
    return !error;
  } catch {
    console.error(`certificados: falha ao auditar ${action} de ${certificateId}`);
    return false;
  }
}

export async function loadEligibility(
  db: Db,
  userId: string,
  course: Course,
  options: { allowExpiredEnrollment?: boolean } = {},
): Promise<{ result: EligibilityResult; config: CertificateConfig; studentName: string }> {
  const [config, enrollments, progress, assessments, profile] = await Promise.all([
    getCertificateConfig(course.slug),
    db.from("enrollments").select("status, expires_at").eq("user_id", userId).eq("course_slug", course.slug),
    db.from("lesson_progress").select("lesson_code").eq("user_id", userId).eq("course_slug", course.slug),
    db
      .from("assessments")
      .select("id, kind, module_number, lesson_code, title, is_required, is_published, passing_score_percent")
      .eq("course_slug", course.slug)
      .eq("is_published", true),
    db.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
  ]);
  const failed = enrollments.error ?? progress.error ?? assessments.error ?? profile.error;
  if (failed || !enrollments.data || !progress.data || !assessments.data) {
    throw new Error(`leitura da elegibilidade (${failed?.code ?? "sem dados"})`);
  }

  /* Só as aprovadas interessam: com tentativas ilimitadas, as reprovadas poderiam passar do limite de linhas. */
  const ids = assessments.data.map((item) => item.id);
  const attempts = ids.length
    ? await db
        .from("assessment_attempts")
        .select("assessment_id, score_percent, passed")
        .eq("user_id", userId)
        .eq("passed", true)
        .in("assessment_id", ids)
        .order("score_percent", { ascending: false })
    : { data: [], error: null };
  if (attempts.error) throw new Error(`leitura das tentativas (${attempts.error.code})`);

  const studentName = profile.data?.full_name?.replace(/\s+/g, " ").trim() ?? "";
  const result = evaluateEligibility({
    enrollments: enrollments.data.map((row) => ({ status: row.status, expiresAt: row.expires_at ?? null })),
    requiredLessonCodes: course.modules.flatMap((module) => module.lessons.map((lesson) => lesson.code)),
    completedLessonCodes: progress.data.map((row) => row.lesson_code),
    assessments: assessments.data.map((item) => ({
      ...item,
      attempts: attempts.data.filter((attempt) => attempt.assessment_id === item.id),
    })),
    studentName,
    config,
    allowExpiredEnrollment: options.allowExpiredEnrollment,
  });
  return { result, config, studentName };
}

/** Gera, guarda e registra um certificado. Lança em caso de falha, sem deixar arquivo órfão quando dá para saber. */
export async function issueCertificate(input: {
  db: Db;
  userId: string;
  course: Course;
  config: CertificateConfig;
  studentName: string;
  finalScore: number | null;
  audit: { action: "certificate.issued" | "certificate.reissued"; actor: CertificateActor; metadata?: object };
  replacesId?: string;
  /** Roda com o PDF já guardado, logo antes de inserir (a reemissão revoga o antigo aqui). */
  beforeInsert?: () => Promise<void>;
}): Promise<{ certificate: StudentCertificate; auditOk: boolean }> {
  const { db, userId, course, config, studentName } = input;
  const workloadMinutes = config.workloadMinutes;
  if (!workloadMinutes) throw new Error("carga horária não configurada");

  const { data: sequence, error: sequenceError } = await db.rpc("reserve_certificate_number");
  if (sequenceError || !sequence) throw new Error(`reserva do número (${sequenceError?.code ?? "sem valor"})`);

  const id = randomUUID();
  const number = `${config.numberPrefix}-${String(sequence).padStart(6, "0")}`;
  const token = generateVerificationToken();
  const issuedAt = new Date();
  const pdf = await renderCertificatePdf({
    studentName,
    courseTitle: course.title,
    instructorName: config.instructorName,
    contentSummary: config.contentSummary,
    workloadMinutes,
    issuedAt,
    certificateNumber: number,
    verificationUrl: absoluteUrl(`/validar-certificado/${token}`),
  });

  const files = db.storage.from(BUCKET);
  const pdfPath = `${userId}/${id}.pdf`;
  const upload = await files.upload(pdfPath, Buffer.from(pdf), { contentType: "application/pdf", upsert: false });
  if (upload.error) throw new Error(`envio do PDF (${upload.error.message})`);
  const discard = async () => {
    const { error } = await files.remove([pdfPath]);
    if (error) console.error(`certificados: PDF órfão em ${pdfPath} (${error.message})`);
  };

  try {
    await input.beforeInsert?.();
  } catch (error) {
    await discard();
    throw error;
  }

  const inserted = await db
    .from("certificates")
    .insert({
      id,
      user_id: userId,
      course_slug: course.slug,
      certificate_number: number,
      verification_token_hash: hashVerificationToken(token),
      workload_minutes: workloadMinutes,
      final_score: input.finalScore,
      issued_at: issuedAt.toISOString(),
      pdf_storage_path: pdfPath,
      student_name_snapshot: studentName,
      course_title_snapshot: course.title,
      course_content_snapshot: config.contentSummary,
      instructor_name_snapshot: config.instructorName,
      replaces_certificate_id: input.replacesId ?? null,
    })
    .select(STUDENT_COLUMNS)
    .single();

  let certificate: StudentCertificate | null = inserted.data;
  if (inserted.error) {
    /* Corrida (23505) ou resposta perdida: quem decide é o que está no banco. Sem conseguir ler, o PDF fica. */
    const current = await db
      .from("certificates")
      .select(STUDENT_COLUMNS)
      .eq("user_id", userId)
      .eq("course_slug", course.slug)
      .eq("status", "issued")
      .maybeSingle();
    if (current.error) throw new Error(`gravação do certificado (${inserted.error.code})`);
    if (current.data?.id !== id) {
      await discard();
      if (inserted.error.code === "23505" && current.data) return { certificate: current.data, auditOk: true };
      throw new Error(`gravação do certificado (${inserted.error.code})`);
    }
    certificate = current.data;
  }
  if (!certificate) throw new Error("gravação do certificado (sem retorno)");

  const auditOk = await writeCertificateAudit(db, input.audit.action, input.audit.actor, id, {
    ...input.audit.metadata,
    certificate_number: number,
    course_slug: course.slug,
    user_id: userId,
  });
  return { certificate, auditOk };
}

/** Devolve o certificado ativo ou, se o aluno já cumpre tudo, emite. Idempotente. */
export async function ensureCertificate(userId: string, courseSlug: string): Promise<EnsureCertificateResult> {
  const course = getCourse(courseSlug);
  if (!course) return { status: "unavailable", reason: "unknown_course" };
  if (!certificatesConfigured()) return { status: "unavailable", reason: "not_configured" };

  try {
    const db = createSupabaseAdminClient();
    const history = await db
      .from("certificates")
      .select(`${STUDENT_COLUMNS}, revoked_by` as const)
      .eq("user_id", userId)
      .eq("course_slug", courseSlug)
      .order("issued_at", { ascending: false });
    if (history.error) throw new Error(`leitura dos certificados (${history.error.code})`);

    const active = history.data.find((row) => row.status === "issued");
    if (active) {
      const { revoked_by: _, ...certificate } = active;
      return { status: "issued", certificate };
    }
    /* Revogação feita pela administração não se desfaz sozinha. A automática (reembolso) não tem autor: uma nova
       compra volta a passar pela elegibilidade.
       shortcut: `revoked_by` vira nulo se a conta do admin for apagada; aí o bloqueio some. Gravar a origem da
       revogação numa coluna própria se isso puder acontecer. */
    if (history.data[0]?.revoked_by) return { status: "unavailable", reason: "revoked" };

    const { result, config, studentName } = await loadEligibility(db, userId, course);
    if (!result.eligible) return { status: "pending", pending: result.pending };

    const { certificate } = await issueCertificate({
      db,
      userId,
      course,
      config,
      studentName,
      finalScore: result.finalScore,
      audit: { action: "certificate.issued", actor: "system" },
    });
    /* Um reembolso pode ter chegado enquanto o PDF era gerado: sem certificado ativo ele não revogou nada. */
    const recheck = await loadEligibility(db, userId, course);
    if (!recheck.result.eligible) {
      const { revokeCertificate } = await import("./revoke");
      await revokeCertificate({
        certificateId: certificate.id,
        reason: "Matrícula deixou de valer durante a emissão",
        actor: "system",
      });
      return { status: "pending", pending: recheck.result.pending };
    }
    return { status: "issued", certificate };
  } catch (error) {
    console.error(`certificados: falha na emissão: ${error instanceof Error ? error.message : "erro"}`);
    return { status: "error", message: GENERIC_ERROR };
  }
}

/** Para depois de concluir aula ou passar num quiz: nunca atrapalha a ação principal. */
export async function ensureCertificateQuietly(userId: string, courseSlug: string): Promise<void> {
  try {
    await ensureCertificate(userId, courseSlug);
  } catch {
    console.error("certificados: falha na emissão automática");
  }
}

export type CertificateDownloadResult =
  | { ok: true; url: string }
  | { ok: false; reason: "not-found" | "not-configured" | "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL assinada de 60 s, só para o dono e só de certificado válido. Não depende de a matrícula seguir no prazo. */
export async function getCertificateDownloadUrl(
  certificateId: string,
  userId: string,
  mode: "inline" | "download",
): Promise<CertificateDownloadResult> {
  if (!certificatesConfigured()) return { ok: false, reason: "not-configured" };
  if (!UUID.test(certificateId)) return { ok: false, reason: "not-found" };

  /* O bucket não tem política para o aluno: a posse é conferida aqui e quem assina é a chave de serviço. */
  const db = createSupabaseAdminClient();
  const { data: row, error } = await db
    .from("certificates")
    .select("pdf_storage_path, certificate_number")
    .eq("id", certificateId)
    .eq("user_id", userId)
    .eq("status", "issued")
    .maybeSingle();
  if (error) {
    console.error(`certificados: falha ao ler o certificado ${certificateId} (${error.code})`);
    return { ok: false, reason: "unavailable" };
  }
  if (!row) return { ok: false, reason: "not-found" };

  const signed = await db.storage
    .from(BUCKET)
    .createSignedUrl(
      row.pdf_storage_path,
      SIGNED_URL_SECONDS,
      mode === "download" ? { download: `certificado-${row.certificate_number}.pdf` } : undefined,
    );
  if (signed.error || !signed.data) {
    console.error(`certificados: falha ao assinar ${certificateId}: ${signed.error?.message ?? "sem URL"}`);
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, url: signed.data.signedUrl };
}
