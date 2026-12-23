import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getRuntimeSecret } from "@/lib/admin/secrets";
import { normalizeCalWebhookPayload } from "@/lib/calcom/normalize";
import { upsertCalBookingFromNormalized } from "@/lib/calcom/sync";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Json } from "@/types/database";

const MAX_BODY_BYTES = 256 * 1024;
const NO_STORE = { "Cache-Control": "no-store" } as const;

function verifyCalSignature(rawBody: string, headerSignature: string, secret: string): boolean {
  const cleanHeader = headerSignature.trim().replace(/^sha256=/i, "").toLowerCase();
  if (!cleanHeader) return false;
  const expectedDigest = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex").toLowerCase();
  const a = Buffer.from(cleanHeader, "utf8");
  const b = Buffer.from(expectedDigest, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const ip = extractClientIp(request.headers);
  const rl = checkRateLimit(`webhook-calcom:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Muitas requisições." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const webhookSecret = await getRuntimeSecret("CALCOM_WEBHOOK_SECRET");
  if (!webhookSecret) {
    return NextResponse.json({ error: "Webhook do Cal.com não configurado." }, { status: 503, headers: NO_STORE });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload excede o limite de 256 KB." }, { status: 413, headers: NO_STORE });
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload excede o limite de 256 KB." }, { status: 413, headers: NO_STORE });
  }

  const signature = request.headers.get("x-cal-signature-256") ?? "";
  if (!verifyCalSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ error: "Assinatura inválida." }, { status: 401, headers: NO_STORE });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400, headers: NO_STORE });
  }

  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return NextResponse.json({ error: "Supabase não configurado no servidor." }, { status: 503, headers: NO_STORE });
  }

  const { triggerEvent, booking } = normalizeCalWebhookPayload(parsedBody);
  const admin = createSupabaseAdminClient();

  const { data: eventLog } = await admin
    .from("calcom_webhook_events")
    .insert({
      booking_uid: booking?.bookingUid ?? "",
      trigger_event: triggerEvent,
      payload: parsedBody as Json,
    })
    .select("id")
    .maybeSingle();

  if (!booking) {
    if (eventLog?.id) {
      await admin
        .from("calcom_webhook_events")
        .update({ processed_at: new Date().toISOString(), error: "Evento sem UID de agendamento (ignorado)." })
        .eq("id", eventLog.id);
    }
    return NextResponse.json({ ok: true, ignored: true, triggerEvent }, { headers: NO_STORE });
  }

  const isCreatedEvent = triggerEvent === "BOOKING_CREATED" || triggerEvent === "BOOKING_REQUESTED";
  const result = await upsertCalBookingFromNormalized(booking, {
    triggerEvent,
    syncLead: isCreatedEvent,
    notifyInbox: true,
  });

  if (eventLog?.id) {
    await admin
      .from("calcom_webhook_events")
      .update({
        processed_at: new Date().toISOString(),
        error: result.ok ? null : (result.error ?? "Erro ao processar agendamento."),
      })
      .eq("id", eventLog.id);
  }

  if (!result.ok) {
    return NextResponse.json({ error: result.error ?? "Erro ao salvar agendamento." }, { status: 500, headers: NO_STORE });
  }

  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/crm");
  revalidatePath("/admin/emails");

  return NextResponse.json({ ok: true, triggerEvent, bookingUid: booking.bookingUid }, { headers: NO_STORE });
}
