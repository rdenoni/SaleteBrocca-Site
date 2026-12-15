import { expect, test, type Page } from "@playwright/test";
import type { StudentSummary } from "../src/lib/student-summary";

/* Quem já tem o curso não compra de novo: a página do curso troca "Quero me inscrever" por "Acessar meu curso" e a
   inscrição troca o pagamento por um aviso. A rota /api/aluno/resumo é simulada (sem Supabase ela responde 401). */

const SLUG = "dificuldades-na-aprendizagem";
const COURSE_URL = `/cursos/${SLUG}`;
const PURCHASE_URL = `${COURSE_URL}/compra`;
const STUDENT_COURSE = `/area-do-aluno/cursos/${SLUG}`;

function summary(courseSlugs: string[]): StudentSummary {
  return {
    name: "Maria Teste",
    initials: "MT",
    email: "maria.teste@example.com",
    courseCount: courseSlugs.length,
    courseSlugs,
    notifications: [],
  };
}

async function mockStudent(page: Page, courseSlugs: string[]): Promise<void> {
  await page.route("**/api/aluno/resumo", (route) => route.fulfill({ json: summary(courseSlugs) }));
}

const payLink = (page: Page) => page.getByRole("link", { name: "Ir para o pagamento" });

test("quem já tem o curso não vê o pagamento na inscrição", async ({ page }) => {
  await mockStudent(page, [SLUG]);
  await page.goto(PURCHASE_URL);
  await expect(page.getByText("Você já tem este curso.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Acessar meu curso" })).toHaveAttribute("href", STUDENT_COURSE);
  await expect(payLink(page)).toHaveCount(0);
});

test("quem já tem o curso vê Acessar meu curso na página do curso", async ({ page }) => {
  await mockStudent(page, [SLUG]);
  await page.goto(COURSE_URL);
  await expect(page.getByRole("link", { name: "Acessar meu curso" }).first()).toHaveAttribute("href", STUDENT_COURSE);
  await expect(page.getByRole("link", { name: "Quero me inscrever" })).toHaveCount(0);
});

test("aluno sem este curso continua podendo pagar", async ({ page }) => {
  await mockStudent(page, ["outro-curso"]);
  await page.goto(PURCHASE_URL);
  await expect(payLink(page)).toBeVisible();
  await expect(page.locator("[inert]")).toHaveCount(0);
  await expect(page.getByText("Você já tem este curso.")).toHaveCount(0);
});

test("visitante sem login paga normalmente e vê o convite para entrar", async ({ page }) => {
  await page.goto(PURCHASE_URL);
  await expect(payLink(page)).toBeVisible();
  await expect(page.locator("[inert]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Entre na Área do Aluno" })).toBeVisible();
  await page.goto(COURSE_URL);
  await expect(page.getByRole("link", { name: "Quero me inscrever" }).first()).toHaveAttribute("href", PURCHASE_URL);
  await expect(page.getByRole("link", { name: "Acessar meu curso" })).toHaveCount(0);
});

test("resumo lento não trava o pagamento", async ({ page }) => {
  await page.route("**/api/aluno/resumo", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    await route.fulfill({ status: 401, json: {} }).catch(() => {});
  });
  await page.goto(PURCHASE_URL);
  await expect(page.locator("[inert]")).toHaveCount(0, { timeout: 6000 });
  await expect(payLink(page)).toBeVisible();
});
