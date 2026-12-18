import { expect, test, type Page } from "@playwright/test";

/* Dentro de um curso o menu global dá lugar ao menu do curso (modo demonstração: sem Supabase). */
const COURSE = "/area-do-aluno/cursos/dificuldades-na-aprendizagem";
const GLOBAL_NAV = "Seções da Área do Aluno";
const COURSE_NAV = "Seções do curso";

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
}

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(1500); // a entrada em movimento termina antes do print
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `tests/screenshots/current/${name}-${width}.png`, fullPage: true });
}

const PAGES = [
  { name: "curso-aulas", url: COURSE, current: "Aulas", ancestor: false },
  { name: "curso-aula", url: `${COURSE}/aulas/m01-a02`, current: "Aulas", ancestor: true },
  { name: "curso-avaliacoes", url: `${COURSE}/avaliacoes`, current: "Avaliações", ancestor: false },
];

for (const { name, url, current, ancestor } of PAGES) {
  test(`menu do curso em ${name}`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("navigation", { name: GLOBAL_NAV })).toHaveCount(0);
    const nav = page.getByRole("navigation", { name: COURSE_NAV });
    await expect(nav.getByRole("link")).toHaveText(["Meus cursos", "Aulas", "Avaliações"]);
    await expect(nav.getByRole("link", { name: "Meus cursos" })).toHaveAttribute("href", "/area-do-aluno/cursos");
    await expect(nav.getByRole("link", { name: "Aulas" })).toHaveAttribute("href", COURSE);
    await expect(nav.getByRole("link", { name: "Avaliações" })).toHaveAttribute("href", `${COURSE}/avaliacoes`);
    await expect(nav.getByRole("link", { name: current })).toHaveAttribute("aria-current", ancestor ? "true" : "page");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
    for (const link of await nav.getByRole("link").all()) {
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }
    await expect(page.locator("h1")).toHaveCount(1);
    await expectNoHorizontalScroll(page);
    await shot(page, name);
  });
}

test("Aulas só tem módulos e progresso; Avaliações concentra o resto", async ({ page }) => {
  await page.goto(COURSE);
  await expect(page.getByRole("heading", { name: "Módulos e aulas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Seu progresso" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Avaliações|Certificado|Para receber o certificado/ })).toHaveCount(0);

  await page.goto(`${COURSE}/avaliacoes`);
  await expect(page.getByRole("heading", { level: 1, name: "Avaliações" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Módulos e aulas" })).toHaveCount(0);
  /* Demonstração: nenhuma avaliação publicada, e a página diz isso. */
  await expect(page.getByText("Nenhuma avaliação publicada ainda")).toBeVisible();
});

test("o menu global continua fora do curso", async ({ page }) => {
  await page.goto("/area-do-aluno/cursos");
  const nav = page.getByRole("navigation", { name: GLOBAL_NAV });
  await expect(nav.getByRole("link")).toHaveText(["Início", "Meus cursos", "Materiais", "Suporte", "Minha conta"]);
  await expect(page.getByRole("navigation", { name: COURSE_NAV })).toHaveCount(0);
});

test("aula sem quiz publicado não mostra quiz", async ({ page }) => {
  await page.goto(`${COURSE}/aulas/m01-a02`);
  await expect(page.getByRole("heading", { name: "Quiz desta aula" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Concluir aula|Marcar/ }).first()).toBeVisible();
});
