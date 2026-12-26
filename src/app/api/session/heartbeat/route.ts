import { NextResponse } from "next/server";
import { isCleanupDue, sessionRetentionCutoff } from "@/lib/admin/session-retention";
import { findRevokedRow, sessionRowKey } from "@/lib/admin/session-revoke";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isAuthOutage } from "@/lib/supabase/auth-outage";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

// shortcut: limpeza oportunista (no máx. 1x/h por instância do servidor, sem agendador); trocar por função agendada
// (Supabase pg_cron ou Netlify Scheduled Function) se o tráfego cair a ponto de a rota ficar dias sem rodar.
let lastPurgeAt = 0;

async function purgeExpiredSessions(admin: ReturnType<typeof createSupabaseAdminClient>): Promise<void> {
  const now = Date.now();
  if (!isCleanupDue(lastPurgeAt, now, PURGE_INTERVAL_MS)) return;
  lastPurgeAt = now;
  try {
    const { error } = await admin.from("user_sessions").delete().lt("last_seen_at", sessionRetentionCutoff(now));
    if (error) console.error("[heartbeat] falha ao apagar sessões antigas:", error.code, error.message);
  } catch (err) {
    console.error("[heartbeat] falha ao apagar sessões antigas:", err instanceof Error ? err.message : "erro desconhecido");
  }
}

function parseDevice(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navegador";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Dispositivo";
  return `${browser} · ${os}`;
}

function parseNetlifyGeo(header: string | null): {
  city: string | null;
  region: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
} {
  if (!header) return { city: null, region: null, country: null, latitude: null, longitude: null };
  try {
    const decoded = Buffer.from(header, "base64").toString("utf8");
    const geo = JSON.parse(decoded) as {
      city?: string;
      subdivision?: { code?: string; name?: string };
      country?: { code?: string; name?: string };
      latitude?: number;
      longitude?: number;
    };
    return {
      city: geo.city ?? null,
      region: geo.subdivision?.code ?? geo.subdivision?.name ?? null,
      country: geo.country?.code ?? geo.country?.name ?? null,
      latitude: typeof geo.latitude === "number" ? geo.latitude : null,
      longitude: typeof geo.longitude === "number" ? geo.longitude : null,
    };
  } catch {
    return { city: null, region: null, country: null, latitude: null, longitude: null };
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return NextResponse.json({ ok: true, mode: "demo" });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  /* Auth fora do ar não é "sem login": 401 faria o navegador recarregar a página. */
  if (isAuthOutage(authError)) {
    return NextResponse.json({ error: "Falha ao conferir a sessão." }, { status: 503, headers: NO_STORE });
  }

  /* `session_id` do token verificado: identifica a sessão do Supabase Auth, que o painel pode encerrar. */
  const { data: claimsData } = user ? await supabase.auth.getClaims() : { data: null };
  const sessionId = claimsData?.claims.sub === user?.id ? claimsData?.claims.session_id : undefined;
  if (!user || !sessionId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401, headers: NO_STORE });
  }

  const ipAddress = extractClientIp(request.headers);
  const rl = checkRateLimit(`heartbeat:${user.id}:${ipAddress}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Limite de atualizações excedido." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }
  const userAgent = request.headers.get("user-agent") ?? "";
  const deviceLabel = parseDevice(userAgent);
  const geo = parseNetlifyGeo(request.headers.get("x-nf-geo"));

  const admin = createSupabaseAdminClient();

  /* Sessão marcada como encerrada nunca é reativada, nem de um IP novo (um novo login tem outro `session_id`). O
     upsert abaixo não envia `status` (o padrão do banco é 'active'), para um heartbeat em andamento não desfazer o
     encerramento. */
  const { data: revoked, error: readError } = await findRevokedRow(admin, sessionId);
  if (readError) {
    console.error("[heartbeat] falha ao ler sessão:", readError.code, readError.message);
    return NextResponse.json({ error: "Falha ao registrar sessão." }, { status: 500, headers: NO_STORE });
  }
  if (revoked.length > 0) {
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.json({ error: "Sessão encerrada pelo administrador." }, { status: 403, headers: NO_STORE });
  }

  const { error } = await admin.from("user_sessions").upsert(
    {
      user_id: user.id,
      user_email: user.email ?? "",
      /* Uma linha por IP/aparelho: o histórico de acesso não pode ser sobrescrito (Marco Civil, art. 15). */
      session_key: sessionRowKey(sessionId, ipAddress, deviceLabel),
      auth_session_id: sessionId,
      ip_address: ipAddress,
      user_agent: userAgent.slice(0, 300),
      device_label: deviceLabel,
      city: geo.city,
      region: geo.region,
      country: geo.country,
      latitude: geo.latitude,
      longitude: geo.longitude,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "session_key" },
  );
  if (error) {
    console.error("[heartbeat] falha ao gravar sessão:", error.code, error.message);
    return NextResponse.json({ error: "Falha ao registrar sessão." }, { status: 500, headers: NO_STORE });
  }

  await purgeExpiredSessions(admin);
  return NextResponse.json({ ok: true });
}
