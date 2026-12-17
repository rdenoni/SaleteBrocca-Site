/* PDF do certificado: A4 paisagem, só vetor (texto e QR). Sem `server-only`: os testes importam direto; só o
   servidor tem motivo para chamar (lê fontes e logo do disco).

   As medidas são as do modelo (1123×794 px). A página é escalada por 0,75 (px → pt), então todo número abaixo é px. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  LineCapStyle,
  PDFDocument,
  type PDFFont,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  scale,
  setCharacterSpacing,
} from "pdf-lib";
import QRCode from "qrcode";
import { formatWorkload } from "./workload";

export interface CertificatePdfData {
  studentName: string;
  courseTitle: string;
  instructorName: string;
  contentSummary: string;
  workloadMinutes: number;
  issuedAt: Date;
  certificateNumber: string;
  verificationUrl: string;
}

const PX_TO_PT = 0.75;
const PAGE_PT = [841.89, 595.28] as const;
const WIDTH = PAGE_PT[0] / PX_TO_PT;
const HEIGHT = PAGE_PT[1] / PX_TO_PT;
const CENTER = WIDTH / 2;
const SIDE = 96;
const BOTTOM = 60;
const QR_PX = 84;
/** Lado impresso do QR (só os módulos; a margem de silêncio é o branco em volta). */
export const QR_SIZE_PT = QR_PX * PX_TO_PT;

const hex = (value: number) => rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
const NAVY = hex(0x0f2438);
const BLUE_TEXT = hex(0x2a6a9a);
const CYAN = hex(0x18cfd5);
const GRAY = hex(0xd9e1e2);
const CHARCOAL = hex(0x24282b);
const MUTED = hex(0x5b6470);

const FONT_FILES = {
  regular: "NotoSans-Regular.ttf",
  bold: "NotoSans-Bold.ttf",
  black: "NotoSans-Black.ttf",
  serif: "Martel-Regular.ttf",
  serifLight: "Martel-Light.ttf",
} as const;
type FontName = keyof typeof FONT_FILES;

const fileCache = new Map<string, Buffer>();

async function loadFile(relativePath: string): Promise<Buffer> {
  const cached = fileCache.get(relativePath);
  if (cached) return cached;
  const bytes = await readFile(path.join(process.cwd(), relativePath));
  fileCache.set(relativePath, bytes);
  return bytes;
}

type Measure = (text: string, size: number) => number;

/**
 * Nome (ou título) dentro da largura: tenta uma linha nos tamanhos `single`; senão duas linhas equilibradas nos
 * tamanhos `double`; se nem assim couber (texto absurdo), reduz proporcionalmente. Nunca devolve linha mais larga.
 */
export function fitTextLines(
  text: string,
  measure: Measure,
  maxWidth: number,
  sizes: { single: readonly number[]; double: readonly number[] },
): { lines: string[]; size: number } {
  for (const size of sizes.single) {
    if (measure(text, size) <= maxWidth) return { lines: [text], size };
  }

  const words = text.split(" ");
  const smallest = sizes.double.at(-1) ?? sizes.single.at(-1) ?? 12;
  let lines = [text];
  let widest = measure(text, smallest);
  for (let index = 1; index < words.length; index += 1) {
    const split = [words.slice(0, index).join(" "), words.slice(index).join(" ")];
    const width = Math.max(...split.map((line) => measure(line, smallest)));
    if (width < widest) {
      lines = split;
      widest = width;
    }
  }

  for (const size of sizes.double) {
    if (lines.every((line) => measure(line, size) <= maxWidth)) return { lines, size };
  }
  return { lines, size: (smallest * maxWidth) / widest };
}

function wrap(text: string, measure: (line: string) => number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`) <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Até `maxLines` linhas: reduz o tamanho até o mínimo e só então corta com reticências. */
function fitParagraph(
  text: string,
  font: PDFFont,
  maxWidth: number,
  maxLines: number,
  maxSize: number,
  minSize: number,
): { lines: string[]; size: number } {
  let size = maxSize;
  let lines = wrap(text, (line) => font.widthOfTextAtSize(line, size), maxWidth);
  while (size > minSize && (lines.length > maxLines || lines.some((l) => font.widthOfTextAtSize(l, size) > maxWidth))) {
    size -= 0.5;
    lines = wrap(text, (line) => font.widthOfTextAtSize(line, size), maxWidth);
  }
  const truncated = lines.length > maxLines;
  return {
    size,
    lines: lines.slice(0, maxLines).map((line, index) => {
      const cut = truncated && index === maxLines - 1;
      if (!cut && font.widthOfTextAtSize(line, size) <= maxWidth) return line;
      let chars = Array.from(line);
      while (chars.length > 0 && font.widthOfTextAtSize(`${chars.join("")}…`, size) > maxWidth) {
        chars = chars.slice(0, -1);
      }
      return `${chars.join("").replace(/[\s;,]+$/, "")}…`;
    }),
  };
}

/* Espaçamento entre letras: o mesmo valor entra na medida e no desenho, para a centralização ficar exata. */
function spacedWidth(text: string, font: PDFFont, size: number, spacing: number): number {
  return font.widthOfTextAtSize(text, size) + spacing * Math.max(0, Array.from(text).length - 1);
}

interface TextStyle {
  font: PDFFont;
  size: number;
  color?: ReturnType<typeof rgb>;
  spacing?: number;
}

/** `top` é o topo da caixa da linha, em px a partir do alto da página (como no modelo). */
function drawLine(page: PDFPage, text: string, x: number, top: number, style: TextStyle): number {
  const { font, size, color = NAVY, spacing = 0 } = style;
  page.pushOperators(setCharacterSpacing(spacing));
  page.drawText(text, { x, y: HEIGHT - top - size, size, font, color });
  page.pushOperators(setCharacterSpacing(0));
  return spacedWidth(text, font, size, spacing);
}

function drawCentered(page: PDFPage, text: string, top: number, style: TextStyle): void {
  const width = spacedWidth(text, style.font, style.size, style.spacing ?? 0);
  drawLine(page, text, CENTER - width / 2, top, style);
}

function rule(page: PDFPage, x: number, top: number, width: number, height: number, color = NAVY, opacity = 1) {
  page.drawRectangle({ x, y: HEIGHT - top - height, width, height, color, opacity });
}

function frame(page: PDFPage, inset: number, thickness: number, color: ReturnType<typeof rgb>) {
  page.drawRectangle({
    x: inset,
    y: inset,
    width: WIDTH - inset * 2,
    height: HEIGHT - inset * 2,
    borderColor: color,
    borderWidth: thickness,
  });
}

function drawOrnaments(page: PDFPage) {
  frame(page, 28, 1.5, NAVY);
  frame(page, 36, 1, GRAY);
  /* Cantos em "L" arredondados. O caminho SVG cresce para baixo; a escala negativa espelha cada canto. */
  const corner = "M 0 34 L 0 7 Q 0 0 7 0 L 34 0";
  for (const [x, top, flipX, flipY] of [
    [44, 44, 1, 1],
    [WIDTH - 44, 44, -1, 1],
    [44, HEIGHT - 44, 1, -1],
    [WIDTH - 44, HEIGHT - 44, -1, -1],
  ]) {
    page.pushOperators(pushGraphicsState(), scale(flipX, 1));
    page.drawSvgPath(flipY === 1 ? corner : "M 0 -34 L 0 -7 Q 0 0 7 0 L 34 0", {
      x: x * flipX,
      y: HEIGHT - top,
      borderColor: CYAN,
      borderWidth: 1.75,
      borderLineCap: LineCapStyle.Round,
    });
    page.pushOperators(popGraphicsState());
  }
  for (const top of [28, HEIGHT - 28]) rule(page, CENTER - 8, top - 0.75, 16, 1.5, CYAN);
}

function drawQr(page: PDFPage, url: string, x: number, top: number) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
  const cell = QR_PX / modules.size;
  for (let row = 0; row < modules.size; row += 1) {
    /* Módulos escuros vizinhos viram um retângulo só: menos objetos e sem frestas entre eles. */
    let start = -1;
    for (let column = 0; column <= modules.size; column += 1) {
      const dark = column < modules.size && modules.get(row, column) === 1;
      if (dark && start < 0) start = column;
      if (!dark && start >= 0) {
        rule(page, x + start * cell, top + row * cell, (column - start) * cell, cell);
        start = -1;
      }
    }
  }
}

const clean = (value: string) => value.normalize("NFC").replace(/\s+/g, " ").trim();

export async function renderCertificatePdf(data: CertificatePdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const courseTitle = clean(data.courseTitle);
  const instructor = clean(data.instructorName);
  doc.setTitle(`Certificado de conclusão — ${courseTitle}`, { showInWindowTitleBar: true });
  doc.setAuthor("Salete Brocca");
  doc.setCreator("saletebrocca.com");
  doc.setProducer("saletebrocca.com");
  doc.setLanguage("pt-BR");
  doc.setCreationDate(data.issuedAt);
  doc.setModificationDate(data.issuedAt);

  const entries = await Promise.all(
    Object.entries(FONT_FILES).map(async ([name, file]) => {
      const bytes = await loadFile(`src/lib/certificates/fonts/${file}`);
      return [name, await doc.embedFont(bytes, { subset: true })] as const;
    }),
  );
  const font = Object.fromEntries(entries) as Record<FontName, PDFFont>;
  const symbol = await doc.embedPng(await loadFile("public/brand/logo/simbolo-cor.png"));

  const page = doc.addPage([...PAGE_PT]);
  page.pushOperators(scale(PX_TO_PT, PX_TO_PT));
  drawOrnaments(page);

  /* Coluna central, de cima para baixo. */
  const symbolWidth = (52 * symbol.width) / symbol.height;
  page.drawImage(symbol, { x: CENTER - symbolWidth / 2, y: HEIGHT - 60 - 52, width: symbolWidth, height: 52 });

  const eyebrow: Array<[string, ReturnType<typeof rgb>]> = [
    ["SALETE BROCCA ", NAVY],
    ["•", CYAN],
    [" FORMAÇÃO EDUCACIONAL", BLUE_TEXT],
  ];
  const eyebrowStyle = { font: font.bold, size: 12, spacing: 12 * 0.24 };
  const eyebrowWidth = spacedWidth(eyebrow.map(([part]) => part).join(""), font.bold, 12, eyebrowStyle.spacing);
  let x = CENTER - eyebrowWidth / 2;
  for (const [part, color] of eyebrow) {
    x += drawLine(page, part, x, 122, { ...eyebrowStyle, color }) + eyebrowStyle.spacing;
  }

  drawCentered(page, "CERTIFICADO DE CONCLUSÃO", 146, { font: font.black, size: 44, spacing: 44 * 0.06 });
  rule(page, CENTER - 48, 204, 96, 4, CYAN);
  drawCentered(page, "Certificamos que", 222, { font: font.serifLight, size: 17, color: CHARCOAL });

  let top = 250;
  const name = fitTextLines(clean(data.studentName), (t, size) => font.bold.widthOfTextAtSize(t, size), 900, {
    single: [36, 34, 32, 30, 28, 26, 24],
    double: [28, 26, 24, 22, 20, 18],
  });
  for (const line of name.lines) {
    drawCentered(page, line, top, { font: font.bold, size: name.size });
    top += name.size * 1.25;
  }
  top += 6;
  rule(page, CENTER - 310, top, 620, 1, NAVY, 0.35);
  top += 10;
  drawCentered(page, "concluiu o curso", top, { font: font.serifLight, size: 17, color: CHARCOAL });
  top += 30;

  const titleSpacing = (size: number) => size * 0.08;
  const title = fitTextLines(
    courseTitle.toLocaleUpperCase("pt-BR"),
    (t, size) => spacedWidth(t, font.bold, size, titleSpacing(size)),
    900,
    { single: [24, 22, 20], double: [20, 18] },
  );
  for (const line of title.lines) {
    drawCentered(page, line, top, {
      font: font.bold,
      size: title.size,
      color: BLUE_TEXT,
      spacing: titleSpacing(title.size),
    });
    top += title.size * 1.3;
  }
  top += 8;

  const statement = fitParagraph(
    `ministrado por ${instructor}, atendendo aos critérios de conclusão e avaliação estabelecidos para esta formação.`,
    font.serif,
    760,
    2,
    14,
    11,
  );
  for (const line of statement.lines) {
    drawCentered(page, line, top, { font: font.serif, size: statement.size, color: CHARCOAL });
    top += 22;
  }
  top += 12;

  const heading = "CONTEÚDO PROGRAMÁTICO";
  const headingWidth = spacedWidth(heading, font.bold, 12, 12 * 0.2);
  drawCentered(page, heading, top, { font: font.bold, size: 12, spacing: 12 * 0.2 });
  for (const ruleX of [CENTER - headingWidth / 2 - 76, CENTER + headingWidth / 2 + 16]) {
    rule(page, ruleX, top + 7, 60, 1, NAVY, 0.35);
  }
  top += 24;

  const summary = fitParagraph(clean(data.contentSummary), font.regular, 820, 3, 13.5, 11);
  for (const line of summary.lines) {
    drawCentered(page, line, top, { font: font.regular, size: summary.size, color: MUTED });
    top += 19;
  }

  /* Rodapé: 3 + 6 + 3 colunas de 12, com 24 px de intervalo, apoiado na margem inferior. */
  const footerBottom = HEIGHT - BOTTOM;
  const sideColumn = ((WIDTH - SIDE * 2 - 11 * 24) / 12) * 3 + 2 * 24;
  const label = { font: font.regular, size: 11, color: MUTED };
  const value = (text: string): TextStyle => ({
    font: font.bold,
    size: Math.min(15, (15 * sideColumn) / font.bold.widthOfTextAtSize(text, 15)),
  });

  const workload = formatWorkload(data.workloadMinutes);
  const issuedOn = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(data.issuedAt);
  drawLine(page, "Carga horária", SIDE, footerBottom - 82, label);
  drawLine(page, workload, SIDE, footerBottom - 66, value(workload));
  drawLine(page, "Data de emissão", SIDE, footerBottom - 36, label);
  drawLine(page, issuedOn, SIDE, footerBottom - 20, value(issuedOn));

  rule(page, CENTER - 140, footerBottom - 38, 280, 1);
  const signature = Math.min(13, (13 * 450) / font.bold.widthOfTextAtSize(instructor, 13));
  drawCentered(page, instructor, footerBottom - 30, { font: font.bold, size: signature });
  drawCentered(page, "Responsável pelo conteúdo do curso", footerBottom - 12, { ...label, size: 12 });

  const right = WIDTH - SIDE;
  const drawRight = (text: string, fromBottom: number, style: TextStyle) =>
    drawLine(page, text, right - style.font.widthOfTextAtSize(text, style.size), footerBottom - fromBottom, style);
  /* 10 px de branco abaixo do QR: mais que os 4 módulos de margem de silêncio. */
  drawQr(page, data.verificationUrl, right - QR_PX, footerBottom - 52 - QR_PX);
  drawRight("Nº do certificado", 42, label);
  drawRight(data.certificateNumber, 27, value(data.certificateNumber));
  drawRight("Valide pelo QR Code", 8, { ...label, size: 10 });

  return doc.save();
}
