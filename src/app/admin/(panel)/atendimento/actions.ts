"use server";

import { revalidatePath } from "next/cache";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { logAdminAction, requireAdmin } from "@/lib/admin/auth";
import { AGENDA_HOSTS, parseAgendaUrl, parseProfessionalsText } from "@/lib/atendimento/parse";
import { ATENDIMENTO_SETTINGS_KEY } from "@/lib/atendimento/settings";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";

export async function saveAtendimentoAction(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/atendimento");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase para salvar as configurações." };
  }

  const rawAgenda = String(formData.get("agendaUrl") ?? "").trim();
  const agendaUrl = rawAgenda ? parseAgendaUrl(rawAgenda) : null;
  if (rawAgenda && !agendaUrl) {
    return {
      status: "error",
      message: `Link da agenda inválido. Use um endereço https de ${AGENDA_HOSTS.join(", ")}. Nada foi salvo.`,
    };
  }

  const { items, rejectedLines } = parseProfessionalsText(String(formData.get("professionals") ?? "").slice(0, 20000));
  if (rejectedLines.length > 0) {
    return {
      status: "error",
      message: `Linha(s) ${rejectedLines.join(", ")} inválida(s): use "Nome | Função | Cidade | Contato", com contato em https:// ou mailto:. Nada foi salvo.`,
    };
  }

  const { error } = await createSupabaseAdminClient()
    .from("site_settings")
    .upsert(
      { key: ATENDIMENTO_SETTINGS_KEY, value: { agendaUrl, professionals: items } as unknown as Json, updated_by: session.userId },
      { onConflict: "key" },
    );
  if (error) return { status: "error", message: `Não foi possível salvar: ${error.message}` };

  await logAdminAction({
    session,
    action: "atendimento.update",
    targetType: "site_settings",
    targetId: ATENDIMENTO_SETTINGS_KEY,
    metadata: { hasAgenda: Boolean(agendaUrl), professionals: items.length },
  });
  revalidatePath("/atendimento");
  revalidatePath("/admin/atendimento");
  return {
    status: "ok",
    message: `Salvo e publicado na página: agenda ${agendaUrl ? "ativa" : "desligada (usa WhatsApp)"}, ${items.length} profissional(is).`,
  };
}
