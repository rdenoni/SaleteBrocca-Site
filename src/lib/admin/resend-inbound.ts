import { createHmac, timingSafeEqual } from "node:crypto";

/* Entrada de e-mails pelo Resend: confere a assinatura do webhook (Svix) e
   transforma o e-mail recebido na linha que o painel guarda em admin_emails. */

const MAX_CLOCK_SKEW_SECONDS = 5 * 60;

export interface SvixHeaders {
  id: string;
  timestamp: string;
  signature: string;
}

export function verifySvixSignature(
  secret: string,
  headers: SvixHeaders,
  rawBody: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const ts = Number(headers.timestamp);
  if (!headers.id || !Number.isFinite(ts) || Math.abs(nowSeconds - ts) > MAX_CLOCK_SKEW_SECONDS) return false;

  const key = Buffer.from(secret.trim().replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key).update(`${headers.id}.${headers.timestamp}.${rawBody}`).digest();

  // O cabeçalho pode trazer várias assinaturas ("v1,abc v1,def"); basta uma bater.
  return headers.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const given = Buffer.from(sig, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Campos que usamos de GET https://api.resend.com/emails/receiving/{id}. */
export interface ResendReceivedEmail {
  id: string;
  from?: string | null;
  to?: string[] | null;
  subject?: string | null;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string> | null;
}

export interface InboundEmailRow {
  thread_id: string;
  direction: "inbound";
  from_email: string;
  to_email: string;
  subject: string;
  body_text: string;
  status: "unread";
  external_id: string | null;
}

function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Só o endereço: "Maria <maria@x.com>" vira "maria@x.com". */
function bareAddress(value: string): string {
  const match = value.match(/<([^>]+)>/);
  return (match ? match[1] : value).trim();
}

export function buildInboundRow(params: {
  fromEmail: string;
  toEmail: string;
  subject: string;
  bodyText: string;
  threadId?: string;
  externalId?: string | null;
}): InboundEmailRow {
  const subject = (params.subject.trim() || "(sem assunto)").slice(0, 200);
  return {
    thread_id: (params.threadId ?? `${params.fromEmail.toLowerCase()}::${subject.toLowerCase()}`).slice(0, 180),
    direction: "inbound",
    from_email: params.fromEmail,
    to_email: params.toEmail,
    subject,
    body_text: params.bodyText.slice(0, 20000),
    status: "unread",
    external_id: params.externalId ?? null,
  };
}

export function rowFromResendEmail(email: ResendReceivedEmail, fallbackTo: string): InboundEmailRow {
  const fromEmail = bareAddress(email.from ?? email.headers?.from ?? "");
  const bodyText = email.text?.trim() || htmlToText(email.html ?? "") || "(mensagem sem texto)";
  // O endereço de recebimento do Resend (<id>.resend.app) não diz qual caixa recebeu; usa a caixa padrão.
  const originalTo = (email.to ?? []).map(bareAddress).find((addr) => addr && !addr.endsWith(".resend.app"));
  return buildInboundRow({
    fromEmail: fromEmail || "remetente-desconhecido",
    toEmail: originalTo || fallbackTo,
    subject: email.subject ?? "",
    bodyText,
    externalId: email.id,
  });
}
