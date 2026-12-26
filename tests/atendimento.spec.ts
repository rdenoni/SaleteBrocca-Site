import { expect, test } from "@playwright/test";
import { PRIVACY_POLICY_VERSION } from "../src/lib/content/privacy";
import {
  parseAgendaUrl,
  parseAtendimentoSettings,
  parseContactUrl,
  parseProfessionalsText,
} from "../src/lib/atendimento/parse";

test.describe("configurações do Atendimento (lógica pura)", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "lógica pura: basta rodar uma vez");
  });

  test("agenda: só https dos hosts liberados", () => {
    expect(parseAgendaUrl("https://calendly.com/salete/sessao")).toBe("https://calendly.com/salete/sessao");
    expect(parseAgendaUrl("https://app.cal.com/salete")).toBe("https://app.cal.com/salete");
    expect(parseAgendaUrl("http://calendly.com/salete")).toBeNull();
    expect(parseAgendaUrl("https://calendly.com.malicioso.com/x")).toBeNull();
    expect(parseAgendaUrl("https://user:senha@calendly.com/x")).toBeNull();
    expect(parseAgendaUrl("javascript:alert(1)")).toBeNull();
    expect(parseAgendaUrl("")).toBeNull();
  });

  test("contato: https ou mailto, nunca javascript/data", () => {
    expect(parseContactUrl("https://wa.me/5548999990000")).toBe("https://wa.me/5548999990000");
    expect(parseContactUrl("mailto:pro@exemplo.com")).toBe("mailto:pro@exemplo.com");
    expect(parseContactUrl("javascript:alert(1)")).toBeNull();
    expect(parseContactUrl("data:text/html,x")).toBeNull();
  });

  test("profissionais: linhas válidas entram e as inválidas são apontadas", () => {
    const { items, rejectedLines } = parseProfessionalsText(
      ["Ana | Fonoaudióloga · CRFa 1 | Florianópolis · online | https://wa.me/5548", "", "Sem contato | x | y | ", "| x | y | https://a.com"].join("\n"),
    );
    expect(items).toEqual([
      { name: "Ana", role: "Fonoaudióloga · CRFa 1", place: "Florianópolis · online", contactUrl: "https://wa.me/5548" },
    ]);
    expect(rejectedLines).toEqual([3, 4]);
  });

  test("valor salvo corrompido nunca quebra a página", () => {
    expect(parseAtendimentoSettings(null)).toEqual({ agendaUrl: null, professionals: [] });
    expect(parseAtendimentoSettings({ agendaUrl: "http://x.com", professionals: "lixo" })).toEqual({
      agendaUrl: null,
      professionals: [],
    });
  });
});

test.describe("Atendimento", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/atendimento");
  });

  test("uma h1, título da aba e seções", async ({ page }) => {
    await expect(page).toHaveTitle(/Atendimento/);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: "Atendimento" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Atendimento online" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Assessoria para profissionais" })).toBeVisible();
  });

  test("sem preços e sem agenda configurada mostra o WhatsApp no lugar", async ({ page }) => {
    await expect(page.locator("main")).not.toContainText(/R\$\s?\d/);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 3, name: "Agende pelo WhatsApp" })).toBeVisible();
  });

  test("lista de espera: valida, envia para /api/leads e confirma", async ({ page }) => {
    await page.locator("#lista-de-espera summary").click();
    const form = page.locator("#lista-de-espera form");
    await form.getByRole("button", { name: "Entrar na lista" }).click();
    await expect(form.getByText("Informe seu nome completo.")).toBeVisible();
    await expect(form.getByText("É preciso aceitar a política de privacidade.")).toBeVisible();

    await form.getByLabel("Nome completo").fill("Maria da Silva");
    await form.getByLabel("Telefone com DDD").fill("(48) 99999-0000");
    await form.getByRole("checkbox").check();
    const post = page.waitForResponse((res) => res.url().includes("/api/leads") && res.request().method() === "POST");
    await form.getByRole("button", { name: "Entrar na lista" }).click();
    const sent = await post;
    expect(sent.status()).toBe(200);
    expect(sent.request().postDataJSON()).toMatchObject({ consent: true, consentVersion: PRIVACY_POLICY_VERSION });
    await expect(form.getByRole("status")).toContainText("entrou na lista de espera");
  });

  test("/avaliacao redireciona para /atendimento (301)", async ({ page }) => {
    const response = await page.request.get("/avaliacao", { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    expect(response.headers()["location"]).toBe("/atendimento");
  });

  test("sem rolagem horizontal", async ({ page }) => {
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  });
});
