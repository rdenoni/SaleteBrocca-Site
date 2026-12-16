import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { rowFromResendEmail, verifySvixSignature } from "../src/lib/admin/resend-inbound";

/* Entrada de e-mails pelo Resend: assinatura do webhook e linha gravada no painel (dados fictícios). */

// Exemplo publicado na documentação do Svix.
const SVIX_SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const SVIX_ID = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const SVIX_TS = "1614265330";
const SVIX_BODY = '{"test": 2432232314}';
const SVIX_SIG = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=";

function sign(secret: string, id: string, ts: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")}`;
}

test("assinatura do exemplo oficial do Svix é aceita", () => {
  expect(
    verifySvixSignature(SVIX_SECRET, { id: SVIX_ID, timestamp: SVIX_TS, signature: SVIX_SIG }, SVIX_BODY, Number(SVIX_TS)),
  ).toBe(true);
});

test("aceita quando uma das várias assinaturas do cabeçalho bate", () => {
  const signature = `v1,AAAA ${SVIX_SIG}`;
  expect(verifySvixSignature(SVIX_SECRET, { id: SVIX_ID, timestamp: SVIX_TS, signature }, SVIX_BODY, Number(SVIX_TS))).toBe(true);
});

test("recusa corpo alterado, segredo errado, aviso antigo e cabeçalho vazio", () => {
  const now = Number(SVIX_TS);
  const ok = { id: SVIX_ID, timestamp: SVIX_TS, signature: SVIX_SIG };
  expect(verifySvixSignature(SVIX_SECRET, ok, '{"test": 1}', now)).toBe(false);
  expect(verifySvixSignature("whsec_" + Buffer.from("outro-segredo").toString("base64"), ok, SVIX_BODY, now)).toBe(false);
  expect(verifySvixSignature(SVIX_SECRET, ok, SVIX_BODY, now + 10 * 60)).toBe(false);
  expect(verifySvixSignature(SVIX_SECRET, { ...ok, signature: "" }, SVIX_BODY, now)).toBe(false);
  expect(verifySvixSignature(SVIX_SECRET, { ...ok, id: "" }, SVIX_BODY, now)).toBe(false);
});

test("assinatura gerada agora com outro segredo funciona", () => {
  const secret = "whsec_" + Buffer.from("segredo-de-teste-32-bytes-aaaaaa").toString("base64");
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ type: "email.received", data: { email_id: "em_1" } });
  expect(verifySvixSignature(secret, { id: "msg_1", timestamp: ts, signature: sign(secret, "msg_1", ts, body) }, body)).toBe(true);
});

test("e-mail encaminhado vira mensagem não lida com remetente e destino originais", () => {
  const row = rowFromResendEmail(
    {
      id: "em_123",
      from: "Maria Exemplo <maria@exemplo.com>",
      to: ["contato@saletebrocca.com"],
      subject: "Dúvida sobre o curso",
      text: "Olá, gostaria de saber mais.",
    },
    "contato@saletebrocca.com",
  );
  expect(row).toEqual({
    thread_id: "maria@exemplo.com::dúvida sobre o curso",
    direction: "inbound",
    from_email: "maria@exemplo.com",
    to_email: "contato@saletebrocca.com",
    subject: "Dúvida sobre o curso",
    body_text: "Olá, gostaria de saber mais.",
    status: "unread",
    external_id: "em_123",
  });
});

test("sem texto puro usa o HTML; sem nada, avisa que veio vazio", () => {
  const fromHtml = rowFromResendEmail(
    { id: "em_2", from: "a@exemplo.com", subject: "", html: "<p>Linha 1</p><p>Linha &amp; 2</p><style>p{}</style>" },
    "contato@saletebrocca.com",
  );
  expect(fromHtml.body_text).toBe("Linha 1\nLinha & 2");
  expect(fromHtml.subject).toBe("(sem assunto)");
  expect(fromHtml.to_email).toBe("contato@saletebrocca.com");

  const viaResendAddress = rowFromResendEmail(
    { id: "em_4", from: "a@exemplo.com", to: ["qualquer@abc123.resend.app"], text: "oi" },
    "contato@saletebrocca.com",
  );
  expect(viaResendAddress.to_email).toBe("contato@saletebrocca.com");

  const empty = rowFromResendEmail({ id: "em_3", from: "a@exemplo.com", text: "   " }, "contato@saletebrocca.com");
  expect(empty.body_text).toBe("(mensagem sem texto)");
});
