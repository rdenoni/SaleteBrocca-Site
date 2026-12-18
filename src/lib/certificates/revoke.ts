import "server-only";

import { getCourse } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  type CertificateActor,
  certificatesConfigured,
  type EnsureCertificateResult,
  issueCertificate,
  loadEligibility,
  writeCertificateAudit,
} from "./issue";

/* Revogação e reemissão. Nada é apagado: o gatilho do banco só aceita issued -> revoked. */

export type RevocationActor = CertificateActor;
export type RevokeResult = { ok: true } | { ok: false; error: string };

const REVOKED_WITHOUT_AUDIT = "O certificado FOI revogado, mas o registro de auditoria falhou.";

function reasonError(reason: string): string | null {
  return reason.length >= 5 && reason.length <= 500 ? null : "Informe o motivo (de 5 a 500 caracteres).";
}

async function markRevoked(
  db: ReturnType<typeof createSupabaseAdminClient>,
  certificateId: string,
  reason: string,
  actor: RevocationActor,
): Promise<{ revoked: false; error: string } | { revoked: true; auditOk: boolean }> {
  const { data, error } = await db
    .from("certificates")
    .update({
      status: "revoked",
      revoked_at: new Date().toISOString(),
      revoked_by: actor === "system" ? null : actor.id,
      revocation_reason: reason,
    })
    .eq("id", certificateId)
    .eq("status", "issued")
    .select("certificate_number, course_slug, user_id");
  if (error) {
    console.error(`certificados: falha ao revogar ${certificateId} (${error.code})`);
    return { revoked: false, error: "Não foi possível revogar o certificado." };
  }
  if (!data.length) return { revoked: false, error: "Certificado não encontrado ou já revogado." };
  const auditOk = await writeCertificateAudit(db, "certificate.revoked", actor, certificateId, { ...data[0], reason });
  return { revoked: true, auditOk };
}

export async function revokeCertificate(input: {
  certificateId: string;
  reason: string;
  actor: RevocationActor;
}): Promise<RevokeResult> {
  const reason = input.reason.trim();
  const invalid = reasonError(reason);
  if (invalid) return { ok: false, error: invalid };
  if (!certificatesConfigured()) return { ok: false, error: "Banco de dados não configurado." };

  try {
    const result = await markRevoked(createSupabaseAdminClient(), input.certificateId, reason, input.actor);
    if (!result.revoked) return { ok: false, error: result.error };
    return result.auditOk ? { ok: true } : { ok: false, error: REVOKED_WITHOUT_AUDIT };
  } catch {
    console.error(`certificados: falha ao revogar ${input.certificateId}`);
    return { ok: false, error: "Não foi possível revogar o certificado." };
  }
}

/**
 * Reembolso ou estorno (webhooks). Nunca lança. Não revoga se o aluno ainda tem outra matrícula ativa no curso
 * (compra repetida devolvida): o acesso que ele pagou continua de pé.
 */
export async function revokeActiveCertificateForEnrollmentLoss(
  userId: string,
  courseSlug: string,
  reason: string,
): Promise<void> {
  try {
    const db = createSupabaseAdminClient();
    const certificate = await db
      .from("certificates")
      .select("id")
      .eq("user_id", userId)
      .eq("course_slug", courseSlug)
      .eq("status", "issued")
      .maybeSingle();
    if (certificate.error) throw new Error(certificate.error.code);
    if (!certificate.data) return;

    const other = await db
      .from("enrollments")
      .select("id")
      .eq("user_id", userId)
      .eq("course_slug", courseSlug)
      .eq("status", "active")
      .limit(1);
    if (other.error) throw new Error(other.error.code);
    if (other.data.length) {
      console.warn(`certificados: ${certificate.data.id} mantido, há outra matrícula ativa no curso`);
      return;
    }

    const result = await revokeCertificate({ certificateId: certificate.data.id, reason, actor: "system" });
    if (!result.ok) console.error(`certificados: ${certificate.data.id}: ${result.error}`);
  } catch (error) {
    console.error(
      `certificados: falha na revogação automática (${courseSlug}): ${error instanceof Error ? error.message : "erro"}`,
    );
  }
}

/**
 * Revoga o certificado e emite outro com os dados atuais do perfil. Só revoga depois de conferir a elegibilidade
 * (matrícula pode estar vencida) e de o novo PDF estar guardado. Aceita um já revogado (reemissão que ficou pela metade).
 */
export async function reissueCertificate(input: {
  certificateId: string;
  reason: string;
  actor: { id: string; email: string };
}): Promise<EnsureCertificateResult> {
  const reason = input.reason.trim();
  const invalid = reasonError(reason);
  if (invalid) return { status: "error", message: invalid };
  if (!certificatesConfigured()) return { status: "unavailable", reason: "not_configured" };

  let revokedNow = false;
  try {
    const db = createSupabaseAdminClient();
    const old = await db
      .from("certificates")
      .select("id, user_id, course_slug, status")
      .eq("id", input.certificateId)
      .maybeSingle();
    if (old.error) throw new Error(`leitura do certificado (${old.error.code})`);
    if (!old.data) return { status: "error", message: "Certificado não encontrado." };
    const { id, user_id: userId, course_slug: courseSlug, status } = old.data;
    if (!userId) return { status: "error", message: "A conta do aluno foi excluída: não é possível reemitir." };
    const course = getCourse(courseSlug);
    if (!course) return { status: "unavailable", reason: "unknown_course" };

    const replacement = await db.from("certificates").select("id").eq("replaces_certificate_id", id).limit(1);
    if (replacement.error) throw new Error(`leitura dos certificados (${replacement.error.code})`);
    if (replacement.data.length) return { status: "error", message: "Este certificado já foi substituído por outro." };

    if (status === "revoked") {
      const active = await db
        .from("certificates")
        .select("id")
        .eq("user_id", userId)
        .eq("course_slug", courseSlug)
        .eq("status", "issued")
        .limit(1);
      if (active.error) throw new Error(`leitura dos certificados (${active.error.code})`);
      if (active.data.length) return { status: "error", message: "O aluno já tem um certificado válido neste curso." };
    }

    const { result, config, studentName } = await loadEligibility(db, userId, course, {
      allowExpiredEnrollment: true,
    });
    if (!result.eligible) return { status: "pending", pending: result.pending };

    let revokeAuditOk = true;
    const { certificate, auditOk } = await issueCertificate({
      db,
      userId,
      course,
      config,
      studentName,
      finalScore: result.finalScore,
      replacesId: id,
      audit: { action: "certificate.reissued", actor: input.actor, metadata: { reason, replaces_certificate_id: id } },
      beforeInsert:
        status === "issued"
          ? async () => {
              const revocation = await markRevoked(db, id, reason, input.actor);
              if (!revocation.revoked) throw new Error(revocation.error);
              revokedNow = true;
              revokeAuditOk = revocation.auditOk;
            }
          : undefined,
    });
    return {
      status: "issued",
      certificate,
      ...(auditOk && revokeAuditOk ? {} : { warning: "Reemitido, mas o registro de auditoria falhou." }),
    };
  } catch (error) {
    console.error(`certificados: falha na reemissão: ${error instanceof Error ? error.message : "erro"}`);
    return {
      status: "error",
      message: revokedNow
        ? "O certificado anterior FOI revogado, mas o novo não foi emitido. Tente reemitir novamente."
        : "Não foi possível reemitir o certificado. O anterior não foi alterado.",
    };
  }
}
