"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, adminDatabaseReady, UUID } from "@/lib/admin/certificates";
import { logAdminAction, requireAdmin } from "@/lib/admin/auth";
import { certificateSettingsKey } from "@/lib/certificates/config";
import { reissueCertificate, revokeCertificate } from "@/lib/certificates/revoke";
import { getCourse } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

const PATH = "/admin/certificados";
const DEMO = "Modo demonstração: conecte o Supabase para usar esta ação. Nada foi gravado.";
const GONE = "Esse certificado não existe mais. Recarregue a página.";
const REASON_ERROR = "Informe o motivo (de 5 a 500 caracteres).";
const UNAVAILABLE_REASON = {
  not_configured: "O banco de dados não está configurado.",
  unknown_course: "O curso deste certificado não está mais no catálogo.",
  revoked: "O certificado foi revogado pela administração.",
} as const;

const refuse = (error: string): ActionResult => ({ ok: false, error });

async function begin() {
  const session = await requireAdmin(PATH);
  return { session, live: adminDatabaseReady(session.mode) };
}

function validReason(raw: unknown): string | null {
  const reason = typeof raw === "string" ? raw.trim() : "";
  return reason.length >= 5 && reason.length <= 500 ? reason : null;
}

/* O núcleo já grava a auditoria (certificate.revoked / .reissued) com o motivo: não repetir aqui. O banco pode ter
   mudado mesmo com ok:false (ex.: revogou e a auditoria falhou), por isso revalida sempre e repassa o texto. */
export async function revokeCertificateAction(certificateId: string, reasonInput: string): Promise<ActionResult> {
  const { session, live } = await begin();
  if (!live) return refuse(DEMO);
  if (!UUID.test(certificateId)) return refuse(GONE);
  const reason = validReason(reasonInput);
  if (!reason) return refuse(REASON_ERROR);

  const result = await revokeCertificate({
    certificateId,
    reason,
    actor: { id: session.userId, email: session.email },
  });
  revalidatePath(PATH);
  return result.ok ? { ok: true } : refuse(result.error);
}

export async function reissueCertificateAction(certificateId: string, reasonInput: string): Promise<ActionResult> {
  const { session, live } = await begin();
  if (!live) return refuse(DEMO);
  if (!UUID.test(certificateId)) return refuse(GONE);
  const reason = validReason(reasonInput);
  if (!reason) return refuse(REASON_ERROR);

  const result = await reissueCertificate({
    certificateId,
    reason,
    actor: { id: session.userId, email: session.email },
  });
  revalidatePath(PATH);
  switch (result.status) {
    case "issued":
      return {
        ok: true,
        newId: result.certificate.id,
        message: `Novo certificado Nº ${result.certificate.certificate_number} emitido e o anterior foi revogado.`,
        warning: result.warning,
      };
    case "pending":
      return refuse(
        `Não foi possível reemitir: o aluno não cumpre os requisitos agora. Nada foi alterado. ${result.pending
          .map((item) => item.message)
          .join(" ")}`,
      );
    case "unavailable":
      return refuse(`Reemissão indisponível: ${UNAVAILABLE_REASON[result.reason]}`);
    case "error":
      return refuse(result.message);
  }
}

/* ---------------------------------------------------------------------------------------------------------- */

const MAX_WORKLOAD_MINUTES = 99999;
const MAX_READING_MINUTES = 9999;
const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function wholeNumber(raw: string, label: string, min: number, max: number): Parsed<number> {
  const value = Number(raw);
  return /^\d+$/.test(raw) && value >= min && value <= max
    ? { ok: true, value }
    : { ok: false, error: `${label}: informe um número inteiro entre ${min} e ${max}.` };
}

/* Espelha parseCertificateConfig, mas recusa em vez de cair no padrão. */
function parseSettingsForm(formData: FormData, defaultSummary: string): Parsed<Record<string, Json>> {
  const enabled = formData.get("enabled") === "on";

  const workloadRaw = text(formData, "workload_minutes");
  let workload: number | null = null;
  if (workloadRaw) {
    const parsed = wholeNumber(workloadRaw, "Carga horária oficial (minutos)", 1, MAX_WORKLOAD_MINUTES);
    if (!parsed.ok) return parsed;
    workload = parsed.value;
  }
  if (enabled && workload === null) {
    return {
      ok: false,
      error:
        "Não é possível ativar a emissão sem a carga horária oficial: o certificado não pode sair sem ela. Informe os minutos (ou use a soma sugerida) e salve de novo. Nada foi salvo.",
    };
  }

  const reading = wholeNumber(text(formData, "reading_minutes"), "Leitura (minutos)", 0, MAX_READING_MINUTES);
  if (!reading.ok) return reading;

  const prefix = text(formData, "number_prefix").toUpperCase();
  if (prefix.length > 12 || !/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(prefix)) {
    return { ok: false, error: "Prefixo do número: até 12 letras ou dígitos, com hífens entre grupos (ex.: SB-DA)." };
  }

  const instructor = text(formData, "instructor_name");
  if (!instructor || instructor.length > 120) {
    return { ok: false, error: "Nome da professora: informe de 1 a 120 caracteres." };
  }

  const summary = text(formData, "content_summary");
  if (summary.length > 2000) return { ok: false, error: "Conteúdo programático: no máximo 2000 caracteres." };

  return {
    ok: true,
    value: {
      enabled,
      workload_minutes: workload,
      reading_minutes: reading.value,
      number_prefix: prefix,
      instructor_name: instructor,
      /* O formulário mostra o padrão (títulos dos módulos); gravar só o que foi mudado de fato. */
      content_summary: summary && summary !== defaultSummary ? summary : null,
    },
  };
}

export async function saveCertificateSettingsAction(courseSlug: string, formData: FormData): Promise<ActionResult> {
  const { session, live } = await begin();
  if (!live) return refuse(DEMO);
  const course = getCourse(String(courseSlug));
  if (!course) return refuse("Curso fora do catálogo.");

  const parsed = parseSettingsForm(formData, course.modules.map((item) => item.title).join("; "));
  if (!parsed.ok) return refuse(parsed.error);

  const key = certificateSettingsKey(courseSlug);
  const admin = createSupabaseAdminClient();
  const current = await admin.from("site_settings").select("value").eq("key", key).maybeSingle();
  if (current.error) {
    console.error(`admin: ler configuração do certificado (${current.error.code})`);
    return refuse("Não foi possível ler a configuração atual. Nada foi salvo.");
  }
  if (!current.data) return refuse("A configuração deste curso não existe no banco. Nada foi salvo.");

  const stored = current.data.value;
  const old = (stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {}) as Record<string, Json>;
  const before: Record<string, Json> = {};
  const after: Record<string, Json> = {};
  for (const [name, value] of Object.entries(parsed.value)) {
    if ((old[name] ?? null) !== value) {
      before[name] = old[name] ?? null;
      after[name] = value;
    }
  }
  if (!Object.keys(after).length) return { ok: true, message: "Nenhuma alteração: os valores já eram esses." };

  /* shortcut: ler e gravar não é atômico; duas pessoas salvando ao mesmo tempo, a última vence. Chaves
     desconhecidas do JSON são preservadas. */
  const { data, error } = await admin
    .from("site_settings")
    .update({ value: { ...old, ...parsed.value }, updated_by: session.userId })
    .eq("key", key)
    .select("key");
  if (error || !data.length) {
    if (error) console.error(`admin: salvar configuração do certificado (${error.code})`);
    return refuse("Não foi possível gravar no banco. Nada foi salvo; tente de novo.");
  }

  await logAdminAction({
    session,
    action: "certificate.settings_updated",
    targetType: "site_settings",
    targetId: key,
    metadata: { course_slug: courseSlug, before, after },
  });
  revalidatePath(PATH);
  return { ok: true, message: "Configuração salva. Vale para os próximos certificados." };
}
