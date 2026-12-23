import { expect, test } from "@playwright/test";
import { isAdminAreaPath, safeAdminNext } from "../src/lib/admin/admin-paths";
import {
  arrangeItems,
  DASHBOARD_SECTIONS,
  filterItems,
  isResolved,
  parseCatalogFilters,
  parseSyncPayload,
  sectionItems,
  summarizeSources,
} from "../src/lib/dashboard/catalog";
import { DEMO_ITEMS } from "../src/lib/dashboard/demo";

/* Biblioteca do projeto (/dashboard): regras do catálogo e telas no modo demonstração. */

const ITEM = { key: "pastas:a1", section: "manuais", title: "Manual", status: "vigente" };
const payload = (item: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  source: "pastas",
  checkedAt: "2026-01-02T12:00:00.000Z",
  items: [{ ...ITEM, ...item }],
  ...extra,
});

test.describe("regras do /dashboard", () => {
  test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "desktop", "sem tela: basta rodar uma vez"));

  test("o login de administrador só devolve para telas do /admin e do /dashboard", () => {
    expect(safeAdminNext("/dashboard")).toBe("/dashboard");
    expect(safeAdminNext("/dashboard/manuais?q=logo")).toBe("/dashboard/manuais?q=logo");
    expect(safeAdminNext("/admin/crm")).toBe("/admin/crm");
    for (const bad of [
      null,
      "",
      "https://outro.com/dashboard",
      "//outro.com/dashboard",
      "/\\outro.com/dashboard",
      "/dashboard/../area-do-aluno",
      "/dashboardx",
      "/admin/login",
      "/admin/login?next=/dashboard",
      "/area-do-aluno",
    ]) {
      expect(safeAdminNext(bad), String(bad)).toBe("/admin");
    }
    expect(isAdminAreaPath("/dashboard/pecas")).toBe(true);
    expect(isAdminAreaPath("/dashboards")).toBe(false);
  });

  test("a sincronização aceita um item válido e completa os campos vazios", () => {
    const result = parseSyncPayload(payload({ url: "/biblioteca", item_date: "2026-01-31" }));
    expect(result.ok && result.payload.items[0]).toMatchObject({ url: "/biblioteca", item_date: "2026-01-31", body: "", thumb_path: null });
  });

  test("a sincronização recusa dados perigosos, incompletos ou de outra origem", () => {
    const invalid: Record<string, unknown>[] = [
      payload({ url: "javascript:alert(1)" }),
      payload({ url: "//outro.com" }),
      payload({ url: "/\\outro.com" }),
      payload({ url: "http://sem-seguranca.com" }),
      payload({ thumb_path: "../segredo.png" }),
      payload({ item_date: "2026-02-31" }),
      payload({ status: "constructor" }),
      payload({ section: "inexistente" }),
      payload({ title: "   " }),
      payload({ title: 1 }),
      payload({ key: "drive:a1" }),
      payload({ key: "pastas:com espaço" }),
      payload({}, { items: [ITEM, ITEM] }),
      payload({}, { items: [] }),
      payload({}, { source: "toString" }),
      payload({}, { checkedAt: "ontem" }),
    ];
    for (const body of invalid) expect(parseSyncPayload(body).ok, JSON.stringify(body)).toBe(false);
    for (const body of [null, "texto", []]) expect(parseSyncPayload(body).ok).toBe(false);
  });

  test("a busca ignora acentos e exige todas as palavras", () => {
    const find = (q: string) => filterItems(DEMO_ITEMS, { ...parseCatalogFilters({ q }) }).map((item) => item.key);
    expect(find("PLANO acao")).toEqual(["pastas:demo-3"]);
    expect(find("plano legenda")).toEqual([]);
    expect(filterItems(DEMO_ITEMS, parseCatalogFilters({ status: "vigente" }))).toHaveLength(2);
    expect(parseCatalogFilters({ status: "invalido", pagina: "-3" })).toMatchObject({ status: "", page: 1 });
  });

  test("o que vale agora vem antes, o histórico vai para o fim e a ordem da origem se mantém", () => {
    const item = (key: string, source: "site" | "painel" | "drive", kind: string, status: "vigente" | "confirmar" | "aprovado" | "historico", position: number) => ({
      ...DEMO_ITEMS[0],
      key,
      source,
      kind,
      status,
      position,
    });
    const items = [
      item("d", "drive", "Marca", "confirmar", 0),
      item("h", "painel", "Antigos", "historico", 0),
      item("p2", "painel", "Marca", "aprovado", 2),
      item("p1", "painel", "Marca", "aprovado", 1),
      item("s", "site", "Marca", "vigente", 5),
      item("x", "drive", "Pastas", "aprovado", 0),
    ];
    expect(arrangeItems(items).map(({ key }) => key)).toEqual(["s", "p1", "p2", "d", "x", "h"]);
  });

  test("pendências reúnem o que está em aberto em qualquer seção; o resumo conta o que sumiu", () => {
    const open = DEMO_ITEMS.map((item) => (item.key === "painel:demo-4" ? { ...item, status: "pendente" as const } : item));
    expect(sectionItems(open, "pendencias").map((item) => item.key)).toEqual(["painel:demo-1", "painel:demo-4"]);
    const done = open.map((item) => (item.status === "pendente" ? { ...item, missing: true } : item));
    expect(sectionItems(done, "pendencias")).toEqual([]);
    expect(done.filter(isResolved).map((item) => item.key)).toEqual(["painel:demo-1"]);
    const drive = summarizeSources(DEMO_ITEMS).find((source) => source.id === "drive");
    expect(drive).toMatchObject({ total: 1, missing: 1, checkedAt: null });
  });
});

test.describe("telas do /dashboard (demonstração)", () => {
  test("a entrada mostra seções, busca e origens, sem o site público e com noindex", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1, name: "Biblioteca do projeto" })).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('nav[aria-label="Principal"]')).toHaveCount(0);
    await expect(page.locator("footer")).toHaveCount(0);
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");

    const sections = page.getByRole("region", { name: "Seções" });
    await expect(sections.getByRole("link")).toHaveCount(DASHBOARD_SECTIONS.length);
    await expect(page.getByRole("region", { name: "Atualização por origem" })).toContainText("1 não encontrado(s)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await sections.getByRole("link", { name: /Manuais e Design System/ }).click();
    await expect(page).toHaveURL(/\/dashboard\/manuais$/);
    await expect(page.getByRole("heading", { level: 1, name: "Manuais e Design System" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Abrir: Exemplo: manual da marca" })).toHaveAttribute("href", "/biblioteca");
  });

  test("a busca geral filtra os itens e avisa quando não acha nada", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("searchbox", { name: "Buscar em toda a biblioteca" }).fill("plano acao");
    await page.getByRole("button", { name: "Buscar" }).click();
    await expect(page).toHaveURL(/q=plano\+acao/);
    await expect(page.getByRole("heading", { level: 3, name: "Exemplo: plano de ação" })).toBeVisible();
    await expect(page.getByText("1 item · página 1 de 1")).toBeVisible();

    await page.goto("/dashboard?q=nada-disso");
    await expect(page.getByText("Nenhum item encontrado para esta busca.")).toBeVisible();
  });

  test("copiar caminho confirma o sucesso e avisa quando o navegador recusa", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/dashboard/planejamento");
    const copy = page.getByRole("button", { name: "Copiar caminho: Exemplo: plano de ação" });
    await copy.click();
    await expect(copy).toContainText("Copiado");
    await expect(page.getByRole("status").filter({ hasText: "Copiado" })).toHaveCount(1);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("D:\\exemplo\\plano-de-acao.pdf");

    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("bloqueado"));
    });
    await copy.click();
    await expect(copy).toContainText("Não copiou");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("seção que não existe responde 404 e o /admin leva à biblioteca", async ({ page }) => {
    expect((await page.goto("/dashboard/inexistente"))?.status()).toBe(404);
    await page.goto("/admin");
    await expect(page.locator('#admin-sidebar-nav a[href="/dashboard"]')).toHaveCount(1);
  });

  test("a rota de sincronização não aceita nada sem banco e não responde a leitura", async ({ request }) => {
    expect((await request.post("/api/dashboard/sync", { data: payload() })).status()).toBe(503);
    expect((await request.get("/api/dashboard/sync")).status()).toBe(405);
  });
});
