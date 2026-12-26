import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/* Encerramento de verdade: apaga a sessão no Supabase Auth (RPC revoke_auth_sessions) e só então marca as linhas de
   `user_sessions` (uma por IP/aparelho da sessão, ligadas por `auth_session_id`). Recebe o cliente service_role para
   o teste poder passar um falso. */

const IDLE_AFTER_MS = 10 * 60 * 1000;

type SessionRow = Database["public"]["Tables"]["user_sessions"]["Row"];

export function sessionRowKey(sessionId: string, ipAddress: string, deviceLabel: string): string {
  return createHash("sha256").update(JSON.stringify([sessionId, ipAddress, deviceLabel])).digest("hex");
}

/** Uma linha encerrada vale para a sessão inteira, mesmo que o acesso venha de um IP novo. */
export function findRevokedRow(db: SupabaseClient<Database>, sessionId: string) {
  return db.from("user_sessions").select("id").eq("auth_session_id", sessionId).eq("status", "revoked").limit(1);
}

/* Recebe as linhas da mais recente para a mais antiga. Só a mais recente de cada sessão (`latest`) pode estar online;
   uma linha encerrada encerra as demais (um heartbeat em andamento pode ter criado outra logo depois). */
export function describeSessionRows<T extends Pick<SessionRow, "id" | "auth_session_id" | "status" | "last_seen_at">>(
  rows: readonly T[],
  now: number,
): (T & { latest: boolean })[] {
  const revoked = new Set(rows.filter((row) => row.status === "revoked").map((row) => row.auth_session_id));
  const seen = new Set<string>();
  return rows.map((row) => {
    const session = row.auth_session_id ?? row.id;
    const latest = !seen.has(session);
    seen.add(session);
    let status = row.status;
    if (row.auth_session_id && revoked.has(row.auth_session_id)) status = "revoked";
    else if (status === "active" && (!latest || now - Date.parse(row.last_seen_at) > IDLE_AFTER_MS)) status = "idle";
    return { ...row, status, latest };
  });
}

export interface RevokeOutcome {
  status: "ok" | "error";
  message: string;
  /** Preenchido só quando o Auth encerrou de fato; `sessionId` null = todas as sessões do usuário. */
  ended: { userId: string; sessionId: string | null; count: number } | null;
}

function failure(message: string): RevokeOutcome {
  return { status: "error", message, ended: null };
}

export async function revokeSessions(db: SupabaseClient<Database>, rowId: string, all: boolean): Promise<RevokeOutcome> {
  const { data: row, error: readError } = await db
    .from("user_sessions")
    .select("user_id, auth_session_id")
    .eq("id", rowId)
    .maybeSingle();
  if (readError) return failure("Não foi possível ler o registro. Nenhuma sessão foi encerrada.");
  if (!row?.user_id) return failure("Registro não encontrado ou sem usuário. Nenhuma sessão foi encerrada.");

  /* Registro antigo não identifica a sessão: encerrar tudo só quando pedido, nunca por omissão. */
  if (!all && !row.auth_session_id) {
    return failure("Este registro antigo não identifica a sessão. Use Encerrar todas. Nenhuma sessão foi encerrada.");
  }
  const sessionId = all ? null : row.auth_session_id;
  const { data: count, error } = await db.rpc(
    "revoke_auth_sessions",
    sessionId ? { p_user_id: row.user_id, p_session_id: sessionId } : { p_user_id: row.user_id },
  );
  if (error) {
    console.error("[sessoes] falha ao encerrar no Auth:", error.code, error.message);
    return failure("Falha ao encerrar no servidor de login. Considere a sessão ainda ativa e tente novamente.");
  }

  const ended = { userId: row.user_id, sessionId, count: count ?? 0 };
  const update = db.from("user_sessions").update({ status: "revoked" });
  const { error: updateError } = await (sessionId
    ? update.eq("auth_session_id", sessionId)
    : update.eq("user_id", row.user_id));
  if (updateError) {
    console.error("[sessoes] falha ao marcar como encerrada:", updateError.code, updateError.message);
    return { status: "error", message: "O acesso foi encerrado, mas a lista não pôde ser atualizada.", ended };
  }

  const message = !sessionId
    ? `Todas as sessões deste usuário foram encerradas (${ended.count}).`
    : ended.count === 0
      ? "Essa sessão já não existia no servidor de login; os registros dela foram marcados como encerrados."
      : "Sessão encerrada.";
  return { status: "ok", message, ended };
}
