"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { logAdminAction, requireAdmin } from "@/lib/admin/auth";
import { backupKeyChangeRefusal, backupKeyGenerateRefusal } from "@/lib/admin/backup-crypto";
import { MANAGED_INTEGRATION_KEYS, sealSecretValue, type ManagedIntegrationKey } from "@/lib/admin/secrets";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const ALLOWED_KEYS = new Set<string>(MANAGED_INTEGRATION_KEYS.map((k) => k.key));

export interface IntegrationActionState extends AdminActionState {
  /** Chave de backup recém-gerada: devolvida uma única vez, para a cópia fora do sistema. */
  revealed?: string;
}

export async function saveIntegrationVarAction(
  _prev: IntegrationActionState,
  formData: FormData,
): Promise<IntegrationActionState> {
  const session = await requireAdmin("/admin/integracoes");
  const key = String(formData.get("key") ?? "").trim() as ManagedIntegrationKey;
  const mode = String(formData.get("mode") ?? "save").trim();
  const rawValue = String(formData.get("value") ?? "").trim();

  if (!ALLOWED_KEYS.has(key)) {
    return { status: "error", message: "Variável não reconhecida." };
  }

  if (session.mode !== "live" || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return {
      status: "error",
      message: "Modo demonstração: conecte o Supabase para salvar variáveis no painel.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: existing, error: readError } = await admin
    .from("site_settings")
    .select("value")
    .eq("key", "integration_secrets")
    .maybeSingle();

  // Sem a leitura, o upsert abaixo apagaria todas as outras chaves.
  if (readError) {
    return { status: "error", message: `Não foi possível ler as chaves salvas (${readError.message}). Nada foi alterado.` };
  }

  const currentMap: Record<string, string> = {
    ...((existing?.value as Record<string, string> | null) ?? {}),
  };

  let revealed: string | undefined;

  // "generate" nunca substitui uma chave existente (recusa abaixo); salvar e limpar exigem a confirmação.
  if (key === "BACKUP_ENCRYPTION_KEY" && mode !== "generate") {
    const refusal = backupKeyChangeRefusal(currentMap[key], formData.get("confirmBackupKey") === "on");
    if (refusal) return { status: "error", message: refusal };
  }

  if (mode === "clear") {
    delete currentMap[key];
  } else if (mode === "generate") {
    const isBackupKey = key === "BACKUP_ENCRYPTION_KEY";
    const refusal = isBackupKey ? backupKeyGenerateRefusal(process.env.BACKUP_ENCRYPTION_KEY, currentMap[key]) : null;
    if (refusal) return { status: "error", message: refusal };
    const generated = randomBytes(32).toString("hex");
    currentMap[key] = sealSecretValue(generated);
    if (isBackupKey) revealed = generated;
  } else {
    if (!rawValue) {
      return { status: "error", message: `Informe um valor para ${key}.` };
    }
    const meta = MANAGED_INTEGRATION_KEYS.find((k) => k.key === key);
    currentMap[key] = meta?.secret ? sealSecretValue(rawValue) : rawValue;
  }

  const { error } = await admin.from("site_settings").upsert(
    {
      key: "integration_secrets",
      value: currentMap,
      updated_by: session.userId,
    },
    { onConflict: "key" },
  );

  if (error) return { status: "error", message: error.message };

  await logAdminAction({
    session,
    action: `integration_var.${mode}`,
    targetType: "site_settings",
    targetId: key,
  });

  revalidatePath("/admin");
  revalidatePath("/admin/integracoes");
  revalidatePath("/admin/financeiro");
  revalidatePath("/admin/stream");
  revalidatePath("/admin/backup");
  revalidatePath("/admin/marketing");
  revalidatePath("/admin/emails");
  revalidatePath("/admin/agendamentos");

  return {
    status: "ok",
    revealed,
    message:
      mode === "clear"
        ? `Variável ${key} removida do painel.`
        : revealed
          ? "Chave gerada e salva. Copie agora e guarde fora do sistema: ela não será mostrada de novo."
          : mode === "generate"
            ? `Chave segura gerada e salva criptografada para ${key}.`
            : `Variável ${key} salva com sucesso.`,
  };
}
