import { expect, test } from "@playwright/test";
import {
  DELETION_SUBJECT,
  buildPersonalDataExport,
  deletionRequestBody,
  exportFilename,
  ownLeads,
  ownTransactions,
} from "../src/app/area-do-aluno/conta/meus-dados";

/* LGPD "baixar meus dados": monta só o que é da pessoa e tira os campos internos (dados fictícios). */

const EMAIL = "Ana_Souza@Example.com";
const lead = (email: string, extra = {}) => ({ id: email, name: "Ana", email, whatsapp: "", source: "contato", utm: {}, consent_at: "x", consent_version: "v", created_at: "x", updated_at: "x", notes: "NOTA INTERNA", tags: ["vip"], status: "lost", converted_user_id: "u", ...extra });

test("nome do arquivo leva a data em YYYY-MM-DD", () => {
  expect(exportFilename(new Date("2026-12-16T15:30:00Z"))).toBe("meus-dados-saletebrocca-2026-12-16.json");
});

test("leads: só o e-mail exato (sem curinga do ilike) e sem notas internas", () => {
  const rows = [lead("ana_souza@example.com"), lead("anaxsouza@example.com"), lead("ana_souza@example.com.br")];
  const mine = ownLeads(rows, EMAIL);
  expect(mine).toHaveLength(1);
  expect(JSON.stringify(mine)).not.toMatch(/NOTA INTERNA|vip|converted_user_id|lost/);
  expect(mine[0].email).toBe("ana_souza@example.com");
  expect(mine[0]).toMatchObject({ consent_at: "x", consent_version: "v" });
});

test("compras achadas por id e por e-mail não se repetem e saem sem taxas", () => {
  const tx = { id: "t1", platform: "kiwify", order_id: "o1", product_name: "Curso", gross_amount_cents: 100, fee_amount_cents: 9, net_amount_cents: 91, refund_reason: "interno", status: "paid" };
  const merged = ownTransactions([tx], [tx, { ...tx, id: "t2" }]);
  expect(merged.map((row) => row.id)).toEqual(["t1", "t2"]);
  expect(JSON.stringify(merged)).not.toMatch(/fee_amount|net_amount|refund_reason/);
});

test("arquivo final: e-mail em minúsculas, chamados sem e-mail da equipe", () => {
  const out = buildPersonalDataExport(
    EMAIL,
    {
      profile: { id: "u" },
      enrollments: [{ course_slug: "a" }],
      lessonProgress: [],
      lessonNotes: [],
      certificates: [{ id: "c", certificate_number: "SB-DA-1", user_id: "u", final_score: 90, verification_token_hash: "HASH", pdf_storage_path: "x.pdf" }],
      assessmentAttempts: [{ id: "t", assessment_id: "a", answers: { q1: "b" }, passed: true, user_id: "u", correct_option_id: "GABARITO" }],
      transactions: [[]],
      leads: [],
      supportTickets: [{ id: "k", ticket_number: 1, subject: "s", user_id: "u", requester_email: "a@b.c" }],
      supportMessages: [{ id: "m", ticket_id: "k", sender_type: "admin", sender_email: "equipe@x.com", sender_id: "adm", body: "oi", created_at: "x" }],
      sessions: [{ id: "s", session_key: "CHAVE-INTERNA", user_id: "u", ip_address: "203.0.113.7", device_label: "Chrome · Windows", city: "Chapecó", last_seen_at: "x", created_at: "x" }],
    },
    new Date("2026-12-16T00:00:00Z"),
  );
  expect(out.email).toBe("ana_souza@example.com");
  expect(out.exportedAt).toBe("2026-12-16T00:00:00.000Z");
  expect(JSON.stringify(out.supportMessages)).not.toMatch(/equipe@x.com|sender_email|sender_id/);
  expect(out.supportMessages[0].body).toBe("oi");
  expect(out.certificates).toEqual([{ id: "c", certificate_number: "SB-DA-1" }]);
  expect(out.assessmentAttempts).toEqual([{ id: "t", assessment_id: "a", answers: { q1: "b" }, passed: true }]);
  expect(out.accessSessions).toHaveLength(1);
  expect(out.accessSessions[0]).toMatchObject({ ip_address: "203.0.113.7", device_label: "Chrome · Windows", city: "Chapecó" });
  expect(JSON.stringify(out.accessSessions)).not.toMatch(/CHAVE-INTERNA|session_key|user_id/);
});

test("pedido de exclusão: assunto fixo e corpo com e-mail e data", () => {
  expect(DELETION_SUBJECT).toBe("Pedido de exclusão de conta (LGPD)");
  const body = deletionRequestBody("ana@example.com", new Date("2026-12-16T15:30:00Z"));
  expect(body).toContain("ana@example.com");
  expect(body).toContain("2026-12-16T15:30:00.000Z");
});
