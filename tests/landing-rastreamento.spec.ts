import { expect, test, type Page } from "@playwright/test";

/* Rastreamento da landing estática (public/lp/dificuldades-na-aprendizagem/index.html): consentimento, domínio de
   produção, repasse de parâmetros ao checkout e um dono só para o InitiateCheckout (a Kiwify). */

const LP = "/lp/dificuldades-na-aprendizagem/";
const QUERY = "?utm_source=instagram&fbclid=abc123&msclkid=fora";
const PIXEL_ID = "2576723396490639";

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "lógica de rastreamento: basta rodar uma vez");
  /* nada sai para a Meta durante os testes */
  await page.route(/facebook\.(net|com)/, (route) => route.abort());
});

const banner = (page: Page) => page.getByRole("region", { name: "Aviso de cookies" });
const heroHref = (page: Page) => page.locator("#hero-cta").getAttribute("href");
const fbqCalls = (page: Page) =>
  page.evaluate(() => {
    const fbq = (window as unknown as { fbq?: { queue?: ArrayLike<unknown>[] } }).fbq;
    return fbq?.queue ? fbq.queue.map((args) => Array.from(args)) : null;
  });

test("fora do domínio de produção: sem Pixel; fbclid só vai ao checkout depois de aceitar", async ({ page }) => {
  await page.goto(LP + QUERY);
  await expect(banner(page)).toBeVisible();
  expect(await heroHref(page)).toContain("utm_source=instagram");
  expect(await heroHref(page)).not.toContain("fbclid");

  await banner(page).getByRole("button", { name: "Aceitar" }).click();
  await expect(banner(page)).toBeHidden();
  expect(await heroHref(page)).toContain("fbclid=abc123");
  /* só a lista de parâmetros que a Kiwify registra segue para o checkout */
  expect(await heroHref(page)).not.toContain("msclkid");
  expect(await page.evaluate(() => typeof (window as unknown as { fbq?: unknown }).fbq)).toBe("undefined");
});

test("recusar: fbclid fica fora do link e o Pixel não carrega", async ({ page }) => {
  await page.goto(LP + QUERY);
  await banner(page).getByRole("button", { name: "Recusar" }).click();
  expect(await heroHref(page)).toContain("utm_source=instagram");
  expect(await heroHref(page)).not.toContain("fbclid");
  expect(await page.evaluate(() => typeof (window as unknown as { fbq?: unknown }).fbq)).toBe("undefined");
});

test("no domínio de produção: Pixel só depois de aceitar, com ViewContent e sem InitiateCheckout no clique", async ({
  page,
  baseURL,
}) => {
  /* serve a landing local como se fosse saletebrocca.com */
  await page.route("https://saletebrocca.com/**", async (route) => {
    const { pathname, search } = new URL(route.request().url());
    const response = await route.fetch({ url: `${baseURL}${pathname}${search}` });
    await route.fulfill({ response });
  });

  await page.goto(`https://saletebrocca.com${LP}${QUERY}`);
  await expect(banner(page)).toBeVisible();
  expect(await fbqCalls(page)).toBeNull();

  await banner(page).getByRole("button", { name: "Aceitar" }).click();
  await expect.poll(() => fbqCalls(page)).not.toBeNull();
  const calls = (await fbqCalls(page)) ?? [];
  expect(calls).toContainEqual(["init", PIXEL_ID]);
  /* eventos automáticos da Meta desligados, e antes do init (senão não valem) */
  const autoConfig = calls.findIndex((c) => c[0] === "set" && c[1] === "autoConfig" && c[2] === false && c[3] === PIXEL_ID);
  expect(autoConfig).toBeGreaterThanOrEqual(0);
  expect(autoConfig).toBeLessThan(calls.findIndex((c) => c[0] === "init"));
  expect(calls).toContainEqual(["track", "PageView"]);
  expect(calls.some((c) => c[0] === "track" && c[1] === "ViewContent")).toBe(true);

  /* clica no botão de compra sem sair da página: o evento de início de compra é da Kiwify, não da landing */
  await page.evaluate(() => window.addEventListener("click", (e) => e.preventDefault(), true));
  await page.locator("#hero-cta").click();
  const after = (await fbqCalls(page)) ?? [];
  expect(after.some((c) => c[1] === "InitiateCheckout")).toBe(false);
});
