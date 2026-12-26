"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { logAdminAction, requireAdmin } from "@/lib/admin/auth";
import { sessionRetentionCutoff } from "@/lib/admin/session-retention";
import { revokeSessions } from "@/lib/admin/session-revoke";
import { getCurrentAuthSessionId } from "@/lib/admin/sessions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const DEMO_STATE: AdminActionState = { status: "error", message: "Modo demonstração: nada foi alterado." };

export async function revokeSessionAction(_previous: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/sessoes");
  if (session.mode !== "live") return DEMO_STATE;
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { status: "error", message: "Registro não informado. Nenhuma sessão foi encerrada." };

  /* Lido antes de encerrar: depois, o token do próprio admin pode não valer mais. */
  const currentSessionId = await getCurrentAuthSessionId();
  const outcome = await revokeSessions(createSupabaseAdminClient(), id, formData.get("scope") === "all");
  const { ended } = outcome;

  if (ended) {
    await logAdminAction({
      session,
      action: ended.sessionId ? "session.revoke" : "session.revoke_all",
      targetType: "user_sessions",
      targetId: id,
      metadata: { userId: ended.userId, count: ended.count },
    });
    /* O admin encerrou a própria sessão: limpa os cookies e avisa na tela de login. */
    if (ended.userId === session.userId && (!ended.sessionId || ended.sessionId === currentSessionId)) {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut({ scope: "local" });
      redirect("/admin/login?encerrada=1");
    }
    revalidatePath("/admin/sessoes");
  }

  return { status: outcome.status, message: outcome.message };
}

export async function blockSessionIpAction(_previous: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/sessoes");
  if (session.mode !== "live") return DEMO_STATE;
  const ipAddress = String(formData.get("ipAddress") ?? "").trim();
  if (!ipAddress || ipAddress === "—") return { status: "error", message: "Este registro não tem IP para bloquear." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("blocked_ips")
    .upsert({ ip_address: ipAddress, reason: "Bloqueado a partir de Sessões Ativas", blocked_by: session.userId }, { onConflict: "ip_address" });
  if (error) return { status: "error", message: `Não foi possível bloquear o IP ${ipAddress}.` };
  await logAdminAction({ session, action: "ip.block_from_session", targetType: "blocked_ips", targetId: ipAddress });
  revalidatePath("/admin/sessoes");
  revalidatePath("/admin/usuarios");
  return { status: "ok", message: `IP ${ipAddress} bloqueado.` };
}

export async function cleanupOldSessionsAction(): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/sessoes");
  if (session.mode !== "live") return DEMO_STATE;

  const cutoff = sessionRetentionCutoff(Date.now());
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("user_sessions").delete().lt("last_seen_at", cutoff);
  if (error) return { status: "error", message: "Não foi possível limpar os registros antigos." };
  await logAdminAction({
    session,
    action: "session.cleanup_old",
    targetType: "user_sessions",
    targetId: cutoff,
  });
  revalidatePath("/admin/sessoes");
  return { status: "ok", message: "Registros com mais de 6 meses apagados." };
}
