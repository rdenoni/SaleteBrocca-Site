import { expect, test } from "@playwright/test";
import { accessExpiresAt } from "../src/lib/kiwify/access";

/* Prazo de acesso: o webhook grava o fim (2 anos depois da compra) e a página do curso informa o prazo. */

test("compra confirmada vence 24 meses depois, no mesmo dia", () => {
  expect(accessExpiresAt(24, new Date("2026-12-15T13:00:00.000Z"))).toBe("2028-12-15T13:00:00.000Z");
});

test("curso sem prazo configurado não vence", () => {
  expect(accessExpiresAt(undefined, new Date("2026-12-15T13:00:00.000Z"))).toBeNull();
});

test("a página do curso informa o tempo de acesso", async ({ page }) => {
  await page.goto("/cursos/dificuldades-na-aprendizagem");
  await expect(page.getByText("2 anos a partir da confirmação da compra").first()).toBeVisible();
});

test("os termos de uso informam o prazo de acesso", async ({ page }) => {
  await page.goto("/termos-de-uso");
  await expect(page.getByText("Prazo de acesso:")).toBeVisible();
});
