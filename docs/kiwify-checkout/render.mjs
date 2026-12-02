// Gera as imagens do checkout da Kiwify a partir de pecas.html (2x, para telas retina).
// Uso: node docs/kiwify-checkout/render.mjs
import { chromium } from "@playwright/test";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1300, height: 1300 } });
await page.goto(pathToFileURL(path.join(dir, "pecas.html")).href);
await page.evaluate(() => document.fonts.ready);
for (const id of ["topo", "topo-celular", "produto", "lateral"]) {
  await page.locator(`#${id}`).screenshot({ path: path.join(dir, `${id}.png`) });
}
await browser.close();
