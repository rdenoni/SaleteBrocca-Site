import { expect, test } from "@playwright/test";
import { decorateCheckoutUrl, pickCampaignParams } from "../src/lib/campaign-params";
import { CONSENT_STORAGE_KEY, CONSENT_VERSION } from "../src/lib/consent-constants";

const KIWIFY = "https://pay.kiwify.com.br/49R1AdE";
const COMPRA = "/cursos/dificuldades-na-aprendizagem/compra";
const ENTRADA = "/?utm_source=instagram&utm_campaign=natal&fbclid=abc123";

function consent(marketing: boolean) {
  return {
    cookies: [],
    origins: [
      {
        origin: "http://localhost:3100",
        localStorage: [
          {
            name: CONSENT_STORAGE_KEY,
            value: JSON.stringify({
              version: CONSENT_VERSION,
              timestamp: "2026-01-01T00:00:00.000Z",
              necessary: true,
              analytics: true,
              marketing,
            }),
          },
        ],
      },
    ],
  };
}

test.describe("lógica pura", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "lógica pura: basta rodar uma vez");
  });

  test("pickCampaignParams ignora chaves desconhecidas, vazias e longas demais", () => {
    const picked = pickCampaignParams(
      `?utm_source=%20ig%20&foo=1&utm_medium=&utm_term=${"a".repeat(201)}&utm_content=${"b".repeat(200)}&gclid=x`,
    );
    expect(picked).toEqual({ utm_source: "ig", utm_content: "b".repeat(200), gclid: "x" });
  });

  test("decorateCheckoutUrl acrescenta utm_* e não sobrescreve o que a URL já tem", () => {
    const url = decorateCheckoutUrl(`${KIWIFY}?utm_source=fixo`, { utm_source: "ig", utm_campaign: "natal" }, false);
    const params = new URL(url).searchParams;
    expect(params.get("utm_source")).toBe("fixo");
    expect(params.get("utm_campaign")).toBe("natal");
  });

  test("decorateCheckoutUrl só leva IDs de clique com consentimento", () => {
    const params = { utm_source: "ig", fbclid: "abc" };
    expect(new URL(decorateCheckoutUrl(KIWIFY, params, false)).searchParams.has("fbclid")).toBe(false);
    expect(new URL(decorateCheckoutUrl(KIWIFY, params, true)).searchParams.get("fbclid")).toBe("abc");
  });

  test("decorateCheckoutUrl devolve URL inválida sem mudar", () => {
    expect(decorateCheckoutUrl("não é url", { utm_source: "ig" }, true)).toBe("não é url");
  });
});

test.describe("com marketing aceito", () => {
  test.use({ storageState: consent(true) });

  test("o link de pagamento leva utm_* e fbclid", async ({ page }) => {
    await page.goto(ENTRADA);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("sb-campaign"))).not.toBeNull();
    await page.goto(COMPRA);
    const link = page.getByRole("link", { name: "Ir para o pagamento" }).first();
    await expect(link).toHaveAttribute("href", /utm_source=instagram/);
    const url = new URL((await link.getAttribute("href")) ?? "");
    expect(url.host).toBe("pay.kiwify.com.br");
    expect(url.searchParams.get("utm_campaign")).toBe("natal");
    expect(url.searchParams.get("fbclid")).toBe("abc123");
  });

  test("entrada direta na página de compra com utm_* já leva os parâmetros", async ({ page }) => {
    await page.goto(`${COMPRA}?utm_source=meta&utm_medium=cpc`);
    const link = page.getByRole("link", { name: "Ir para o pagamento" }).first();
    await expect(link).toHaveAttribute("href", /utm_source=meta/);
    expect(new URL((await link.getAttribute("href")) ?? "").searchParams.get("utm_medium")).toBe("cpc");
  });
});

test.describe("com marketing recusado", () => {
  test.use({ storageState: consent(false) });

  test("o link de pagamento leva utm_source mas não fbclid", async ({ page }) => {
    await page.goto(ENTRADA);
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("sb-campaign"))).not.toBeNull();
    await page.goto(COMPRA);
    const link = page.getByRole("link", { name: "Ir para o pagamento" }).first();
    await expect(link).toHaveAttribute("href", /utm_source=instagram/);
    const url = new URL((await link.getAttribute("href")) ?? "");
    expect(url.host).toBe("pay.kiwify.com.br");
    expect(url.searchParams.has("fbclid")).toBe(false);
  });
});
