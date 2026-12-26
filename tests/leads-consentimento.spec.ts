import { expect, test } from "@playwright/test";
import { PRIVACY_POLICY_VERSION } from "../src/lib/content/privacy";

/* /api/leads só grava com aceite explícito da versão atual da política (a gravação de consent_at/consent_version
   exige Supabase; aqui se testa a porta de entrada). */

const lead = { name: "Maria Teste", whatsapp: "(48) 99999-0000", source: "contato" };
const accepted = { ...lead, consent: true, consentVersion: PRIVACY_POLICY_VERSION };

test("API de leads: recusa sem aceite ou com versão errada e aceita a versão atual", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "API: não depende da largura");
  /* IP próprio: o limite é de 10 envios por IP, e os testes dos formulários usam o IP local. */
  const headers = { "x-nf-client-connection-ip": "203.0.113.10" };
  const post = (data: object) => request.post("/api/leads", { data, headers });

  for (const data of [lead, { ...accepted, consent: false }, { ...accepted, consent: "true" }]) {
    const response = await post(data);
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toContain("aceitar a política de privacidade");
  }
  for (const consentVersion of [undefined, "2020-01-01"]) {
    const response = await post({ ...accepted, consentVersion });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toContain("Recarregue a página");
  }
  expect((await post(accepted)).status()).toBe(200);
});
