import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDatabaseReady } from "@/lib/admin/certificates";
import { getRuntimeSecret } from "@/lib/admin/secrets";
import { parseSyncPayload, THUMB_NAME } from "@/lib/dashboard/catalog";
import { prepareThumbUploads, saveSource } from "@/lib/dashboard/store";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/supabase/config";

/* Entrada do script que roda no computador do projeto e atualiza o catálogo do /dashboard.
   O token só serve para isto: não lê o catálogo nem dá acesso ao painel. */

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_THUMBS_PER_CALL = 200;

const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function POST(request: Request) {
  if (!checkRateLimit(`dashboard-sync:${extractClientIp(request.headers)}`, 60, 10 * 60 * 1000).allowed) {
    return fail("Muitas chamadas seguidas. Aguarde alguns minutos.", 429);
  }
  if (!adminDatabaseReady(isSupabaseConfigured() ? "live" : "demo")) return fail("Banco não configurado.", 503);

  const expected = await getRuntimeSecret("DASHBOARD_SYNC_TOKEN");
  if (!expected) return fail("DASHBOARD_SYNC_TOKEN não configurado em Admin → Variáveis & Chaves.", 503);
  const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!timingSafeEqual(digest(received), digest(expected))) return fail("Token inválido.", 401);

  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return fail("Envio grande demais.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("JSON inválido.", 400);
  }

  try {
    const thumbs = (body as { thumbs?: unknown } | null)?.thumbs;
    if (thumbs !== undefined) {
      const valid =
        Array.isArray(thumbs) &&
        thumbs.length <= MAX_THUMBS_PER_CALL &&
        thumbs.every((name) => typeof name === "string" && THUMB_NAME.test(name));
      if (!valid) return fail("Lista de miniaturas inválida.", 400);
      return NextResponse.json({ ok: true, uploads: await prepareThumbUploads(thumbs) });
    }

    const parsed = parseSyncPayload(body);
    if (!parsed.ok) return fail(parsed.error, 400);
    return NextResponse.json({ ok: true, ...(await saveSource(parsed.payload)) });
  } catch (error) {
    console.error("dashboard: sincronização falhou", error);
    return fail("O banco recusou a gravação. Veja os logs do site.", 500);
  }
}
