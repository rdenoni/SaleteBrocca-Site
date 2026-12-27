import { expect, test } from "@playwright/test";
import { backupRepoProblem } from "../src/lib/admin/github-backup";

const answer = (status: number, body: unknown = {}): typeof fetch =>
  async () => new Response(JSON.stringify(body), { status });

test("só libera o envio para um repositório privado acessível", async () => {
  expect(await backupRepoProblem("dono/backups", "t", answer(200, { private: true }))).toBeNull();
  expect(await backupRepoProblem("dono/site", "t", answer(200, { private: false }))).toContain("não é privado");
  expect(await backupRepoProblem("dono/sumiu", "t", answer(404))).toContain("não encontrado");
  expect(await backupRepoProblem("dono/backups", "t", answer(401))).toContain("recusou o token");
  expect(await backupRepoProblem("https://github.com/dono/backups", "t", answer(200, { private: true }))).toContain(
    "formato dono/repositorio",
  );
});
