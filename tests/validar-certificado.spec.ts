import { expect, test } from "@playwright/test";

/* Só o caminho sem banco (token fora do formato): não depende de Supabase nem de certificado real. */
test("token inválido mostra não encontrado, fora dos buscadores e sem Referer", async ({ page }, testInfo) => {
  /* Sem animação de entrada: o print pega a página já montada. */
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/validar-certificado/abc");

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Certificado não encontrado" })).toBeVisible();
  await expect(page.getByRole("link", { name: "página de contato" })).toHaveAttribute("href", "/contato");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.waitForTimeout(1500); // o esmaecimento do banner termina antes do print
  await page.screenshot({ path: `tests/screenshots/current/validar-certificado-${testInfo.project.name}.png`, fullPage: true });
});
