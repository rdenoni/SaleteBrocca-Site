import { expect, test } from "@playwright/test";

/* Admin > Avaliações em modo demonstração: o quiz de aula pode ser escolhido entre as 21 aulas, mas nada é gravado. */
test("Avaliações: select com as 21 aulas e aviso de demonstração ao criar", async ({ page }) => {
  await page.goto("/admin/avaliacoes");
  await expect(page.getByRole("heading", { level: 1, name: "Avaliações" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quizzes das aulas" })).toBeVisible();

  const select = page.getByLabel("Aula do novo quiz");
  await expect(select.locator("option:not([disabled])")).toHaveCount(21);
  await select.selectOption("M01_A02");
  await page.getByRole("button", { name: "Criar quiz de aula" }).click();
  await expect(page.getByText("Modo demonstração: conecte o Supabase para salvar. Nada foi gravado.")).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `tests/screenshots/current/admin-quiz-aula-${width}.png`, fullPage: true });
});
