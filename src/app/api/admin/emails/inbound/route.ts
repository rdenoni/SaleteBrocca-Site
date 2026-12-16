import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getRuntimeSecrets } from "@/lib/admin/secrets";
import {
  buildInboundRow,
  rowFromResendEmail,
  verifySvixSignature,
  type InboundEmailRow,
  type ResendReceivedEmail,
} from "@/lib/admin/resend-inbound";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const DEFAULT_INBOX = "contato@saletebrocca.com";

function safeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function liveDatabase(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

async function saveRow(row: InboundEmailRow) {
  const { error } = await createSupabaseAdminClient().from("admin_emails").insert(row);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (request.headers.get("svix-id")) return handleResendWebhook(request, rawBody);
  return handleTokenPost(request, rawBody);
}

/* Webhook email.received do Resend: os e-mails de contato@ e do Gmail chegam
   aqui por encaminhamento. O aviso só traz o id; o texto vem da API do Resend. */
async function handleResendWebhook(request: Request, rawBody: string) {
  const runtime = await getRuntimeSecrets(["RESEND_INBOUND_WEBHOOK_SECRET", "RESEND_API_KEY", "ADMIN_FROM_EMAIL"]);
  const secret = runtime.RESEND_INBOUND_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "RESEND_INBOUND_WEBHOOK_SECRET não configurado." }, { status: 503 });
  }

  const signed = verifySvixSignature(
    secret,
    {
      id: request.headers.get("svix-id") ?? "",
      timestamp: request.headers.get("svix-timestamp") ?? "",
      signature: request.headers.get("svix-signature") ?? "",
    },
    rawBody,
  );
  if (!signed) return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });

  let event: { type?: string; data?: { email_id?: string } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  if (event.type !== "email.received") return NextResponse.json({ ok: true, ignored: event.type ?? null });

  const emailId = String(event.data?.email_id ?? "").trim();
  if (!emailId) return NextResponse.json({ error: "email_id ausente." }, { status: 400 });
  // Sem banco, erro (não "ok"): assim o Resend tenta de novo e o e-mail não se perde.
  if (!liveDatabase()) {
    return NextResponse.json({ error: "Banco não configurado (SUPABASE_SERVICE_ROLE_KEY)." }, { status: 503 });
  }

  // O Resend reenvia o aviso se não receber 2xx; o mesmo e-mail não pode entrar duas vezes.
  // shortcut: sem índice único em external_id, dois avisos simultâneos ainda podem gravar em dobro; criar o índice se isso aparecer.
  const admin = createSupabaseAdminClient();
  const { data: existing, error: lookupError } = await admin
    .from("admin_emails")
    .select("id")
    .eq("external_id", emailId)
    .limit(1);
  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 });
  if (existing && existing.length > 0) return NextResponse.json({ ok: true, duplicate: true });

  if (!runtime.RESEND_API_KEY) {
    return NextResponse.json({ error: "RESEND_API_KEY não configurada." }, { status: 503 });
  }
  let email: ResendReceivedEmail;
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
      headers: { Authorization: `Bearer ${runtime.RESEND_API_KEY}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error("[emails/inbound] Resend não devolveu o e-mail recebido", res.status);
      const message =
        res.status === 401 || res.status === 403
          ? "RESEND_API_KEY sem permissão para ler e-mails recebidos (use uma chave Full access)."
          : `Resend respondeu ${res.status} ao buscar o e-mail.`;
      return NextResponse.json({ error: message }, { status: 502 });
    }
    email = (await res.json()) as ResendReceivedEmail;
  } catch (err) {
    console.error("[emails/inbound] Falha ao buscar o e-mail no Resend", err instanceof Error ? err.name : "erro");
    return NextResponse.json({ error: "Resend não respondeu ou devolveu resposta inválida." }, { status: 502 });
  }
  return saveRow(rowFromResendEmail({ ...email, id: emailId }, runtime.ADMIN_FROM_EMAIL || DEFAULT_INBOX));
}

/* Envio direto com x-inbound-token e JSON { from, subject, text }. */
async function handleTokenPost(request: Request, rawBody: string) {
  const runtime = await getRuntimeSecrets(["ADMIN_EMAIL_INBOUND_TOKEN", "ADMIN_FROM_EMAIL"]);
  const expectedToken = runtime.ADMIN_EMAIL_INBOUND_TOKEN;
  if (!expectedToken) {
    return NextResponse.json({ error: "ADMIN_EMAIL_INBOUND_TOKEN não configurado." }, { status: 503 });
  }
  const token = request.headers.get("x-inbound-token")?.trim() ?? "";
  if (!token || !safeMatch(token, expectedToken)) {
    return NextResponse.json({ error: "Token inválido." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const fromEmail = String(body.from ?? body.from_email ?? "").trim();
  const bodyText = String(body.text ?? body.body_text ?? "").trim();
  if (!fromEmail || !bodyText) {
    return NextResponse.json({ error: "Remetente e corpo são obrigatórios." }, { status: 400 });
  }
  if (!liveDatabase()) return NextResponse.json({ ok: true, mode: "demo" });

  return saveRow(
    buildInboundRow({
      fromEmail,
      toEmail: String(body.to ?? body.to_email ?? runtime.ADMIN_FROM_EMAIL ?? DEFAULT_INBOX).trim(),
      subject: String(body.subject ?? ""),
      bodyText,
      threadId: body.thread_id ? String(body.thread_id) : undefined,
      externalId: body.id ? String(body.id) : null,
    }),
  );
}
