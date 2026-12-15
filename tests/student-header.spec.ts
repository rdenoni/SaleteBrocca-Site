import { expect, test, type Locator, type Page } from "@playwright/test";
import type { StudentSummary } from "../src/lib/student-summary";

/* Cabeçalho com aluno logado: sino com selo de novas e menu da conta no lugar da pílula "Área do Aluno".
   A rota /api/aluno/resumo é simulada (dados fictícios): sem Supabase ela responde 401 e o cabeçalho fica como o público. */

const SUMMARY_URL = "**/api/aluno/resumo";
const TOUCH_TARGET = 48;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function sampleSummary(): StudentSummary {
  const now = Date.now();
  return {
    name: "Maria Teste",
    initials: "MT",
    email: "maria.teste@example.com",
    courseCount: 1,
    courseSlugs: ["dificuldades-na-aprendizagem"],
    notifications: [
      {
        id: "support-1",
        kind: "support",
        title: "A equipe respondeu seu chamado #12",
        href: "/area-do-aluno/suporte",
        at: new Date(now - 2 * HOUR_MS).toISOString(),
      },
      {
        id: "purchase-dificuldades-na-aprendizagem",
        kind: "purchase",
        title: "Compra confirmada: Dificuldades na Aprendizagem",
        href: "/area-do-aluno/conta",
        at: new Date(now - 3 * DAY_MS).toISOString(),
      },
    ],
  };
}

async function mockStudent(page: Page): Promise<void> {
  await page.route(SUMMARY_URL, (route) => route.fulfill({ json: sampleSummary() }));
}

const banner = (page: Page): Locator => page.getByRole("banner");
const chip = (page: Page): Locator => banner(page).getByRole("button", { name: /^Conta de/ });
const bell = (page: Page): Locator => banner(page).getByRole("button", { name: /^Notificações/ });
const pill = (page: Page): Locator => banner(page).getByRole("link", { name: "Área do Aluno" });

async function expectTarget48(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(TOUCH_TARGET);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(TOUCH_TARGET);
}

/* Espera a entrada do cabeçalho terminar: durante ela o retângulo medido tem erro de ponto flutuante. */
async function openPage(page: Page): Promise<void> {
  await page.goto("/cursos");
  const actions = banner(page).locator('[class*="actions"]').first();
  await expect(actions).toHaveCSS("opacity", "1");
  await expect(actions).toHaveCSS("transform", "none");
}

test.describe("cabeçalho do aluno logado", () => {
  test.beforeEach(async ({ page }) => {
    await mockStudent(page);
    await openPage(page);
  });

  test("mostra o sino com 2 novas e o menu da conta no lugar da pílula", async ({ page }) => {
    await expect(chip(page)).toBeVisible();
    await expect(bell(page)).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName("Notificações, 2 novas");
    await expect(bell(page).getByText("2", { exact: true })).toBeVisible();
    await expect(pill(page)).toHaveCount(0);
  });

  test("o menu da conta abre, lista os links e Esc fecha devolvendo o foco", async ({ page }) => {
    await chip(page).click();
    await expect(chip(page)).toHaveAttribute("aria-expanded", "true");
    const menu = banner(page).getByRole("menu");
    for (const label of ["Início", "Meus cursos", "Minha conta", "Sair"]) {
      await expect(menu.getByRole("menuitem", { name: label })).toBeVisible();
    }
    await expect(menu.getByRole("menuitem", { name: "Início" })).toHaveAttribute("href", "/area-do-aluno");
    await expect(banner(page).getByText("maria.teste@example.com")).toBeVisible();
    await page.screenshot({ path: `tests/screenshots/current/cabecalho-aluno-menu-${page.viewportSize()?.width}.png` });

    await page.keyboard.press("Escape");
    await expect(chip(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
    await expect(chip(page)).toBeFocused();
  });

  test("o sino lista as notificações, o selo some ao abrir e só há um painel aberto", async ({ page }) => {
    await chip(page).click();
    await bell(page).click();
    await expect(bell(page)).toHaveAttribute("aria-expanded", "true");
    await expect(chip(page)).toHaveAttribute("aria-expanded", "false");

    const panel = banner(page).getByRole("region", { name: "Notificações" });
    await expect(panel.getByRole("link")).toHaveCount(2);
    await expect(panel.getByRole("link").first()).toContainText("A equipe respondeu seu chamado #12");
    await expect(panel.getByRole("link").first()).toContainText("Suporte");
    await expect(panel.getByRole("button", { name: "Marcar como lidas" })).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName("Notificações");
    await expect(bell(page).getByText("2", { exact: true })).toHaveCount(0);
    await page.screenshot({ path: `tests/screenshots/current/cabecalho-aluno-sino-${page.viewportSize()?.width}.png` });

    await page.keyboard.press("Escape");
    await expect(bell(page)).toBeFocused();
    await expect(panel).toHaveCount(0);
  });

  test("clicar fora fecha o painel", async ({ page }) => {
    await bell(page).click();
    await expect(bell(page)).toHaveAttribute("aria-expanded", "true");
    await page.mouse.click(4, 400);
    await expect(bell(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("os alvos têm 48px e o cabeçalho não gera rolagem horizontal", async ({ page }) => {
    await expectTarget48(bell(page));
    await expectTarget48(chip(page));
    const hamburger = banner(page).getByRole("button", { name: "Abrir menu" });
    const width = page.viewportSize()?.width ?? 0;
    if (width < 1100) {
      await expectTarget48(hamburger);
      /* Tudo cabe dentro da barra branca (a logo é a peça rígida). */
      const barBox = await banner(page).locator(":scope > div").first().boundingBox();
      const lastBox = await hamburger.boundingBox();
      expect((lastBox?.x ?? 0) + (lastBox?.width ?? 0)).toBeLessThanOrEqual((barBox?.x ?? 0) + (barBox?.width ?? 0));
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await chip(page).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await bell(page).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const popoverBox = await banner(page).getByRole("region", { name: "Notificações" }).boundingBox();
    expect(popoverBox?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((popoverBox?.x ?? 0) + (popoverBox?.width ?? 0)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `tests/screenshots/current/cabecalho-aluno-${width}.png` });
  });

  test("o menu móvel mostra os links da conta e Sair no lugar da Área do Aluno", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "roda só no projeto de 375px");
    await banner(page).getByRole("button", { name: "Abrir menu" }).click();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    for (const label of ["Início", "Meus cursos", "Minha conta"]) {
      await expect(dialog.getByRole("link", { name: label })).toBeVisible();
    }
    await expect(dialog.getByRole("button", { name: "Sair" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Área do Aluno" })).toHaveCount(0);
  });
});

test.describe("cabeçalho sem aluno logado", () => {
  test("com 401 a pílula Área do Aluno continua e não há sino", async ({ page }) => {
    await page.route(SUMMARY_URL, (route) => route.fulfill({ status: 401, json: {} }));
    await openPage(page);
    await expect(pill(page)).toBeVisible();
    await expect(pill(page)).toHaveAttribute("href", "/area-do-aluno");
    await expect(bell(page)).toHaveCount(0);
    await expect(chip(page)).toHaveCount(0);
  });
});
