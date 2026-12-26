import "server-only";
import { describeSessionRows } from "@/lib/admin/session-revoke";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserSessionStatus } from "@/types/database";

export interface AdminSessionRow {
  id: string;
  userEmail: string;
  status: UserSessionStatus;
  ipAddress: string;
  deviceLabel: string;
  location: string;
  coordinates: string;
  lastSeenAt: string;
  /** Sem usuário não há o que encerrar. */
  hasUser: boolean;
  /** Falso em registros antigos, que só permitem encerrar todas as sessões do usuário. */
  hasAuthSession: boolean;
  isOwnUser: boolean;
  isCurrent: boolean;
}

export interface AdminSessionsSnapshot {
  mode: "live" | "demo";
  activeCount: number;
  idleCount: number;
  totalCount: number;
  sessions: readonly AdminSessionRow[];
}

function hasServerDb(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/** `session_id` do JWT verificado desta requisição (a sessão do Supabase Auth). */
export async function getCurrentAuthSessionId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims.session_id ?? null;
}

export async function getAdminSessionsSnapshot(viewerUserId: string): Promise<AdminSessionsSnapshot> {
  if (!hasServerDb()) {
    return { mode: "demo", activeCount: 0, idleCount: 0, totalCount: 0, sessions: [] };
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("user_sessions").select("*").order("last_seen_at", { ascending: false }).limit(200);
  const now = Date.now();
  const currentSessionId = await getCurrentAuthSessionId();

  const rows = describeSessionRows(data ?? [], now);

  const sessions: AdminSessionRow[] = rows.map((row) => {
    const locParts = [row.city, row.region, row.country].filter(Boolean);
    const coordinates =
      typeof row.latitude === "number" && typeof row.longitude === "number"
        ? `${row.latitude.toFixed(4)}, ${row.longitude.toFixed(4)}`
        : "—";

    return {
      id: row.id,
      userEmail: row.user_email || "Anônimo",
      status: row.status,
      ipAddress: row.ip_address || "—",
      deviceLabel: row.device_label,
      location: locParts.length > 0 ? locParts.join(", ") : "—",
      coordinates,
      lastSeenAt: row.last_seen_at,
      hasUser: Boolean(row.user_id),
      hasAuthSession: Boolean(row.auth_session_id),
      isOwnUser: row.user_id === viewerUserId,
      isCurrent: Boolean(row.auth_session_id) && row.auth_session_id === currentSessionId,
    };
  });

  /* Os totais contam sessões, não linhas: trocar de rede não vira uma segunda pessoa online. */
  const latest = rows.filter((row) => row.latest);

  return {
    mode: "live",
    activeCount: latest.filter((row) => row.status === "active").length,
    idleCount: latest.filter((row) => row.status === "idle").length,
    totalCount: latest.length,
    sessions,
  };
}
