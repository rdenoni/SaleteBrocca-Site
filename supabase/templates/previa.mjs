// Prévia dos modelos de e-mail (desktop e celular). Uso: node supabase/templates/previa.mjs
// Saída: tests/screenshots/current/email-<modelo>-<largura>.png
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(dir, "../../tests/screenshots/current");
const browser = await chromium.launch({ channel: "msedge" });
for (const name of ["convite", "recuperar-senha"]) {
  const html = (await readFile(path.join(dir, `${name}.html`), "utf8"))
    .replaceAll("{{ .SiteURL }}", "https://saletebrocca.com")
    .replaceAll("{{ .TokenHash }}", "exemplo");
  for (const width of [640, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(out, `email-${name}-${width}.png`), fullPage: true });
    await page.close();
  }
}
await browser.close();
