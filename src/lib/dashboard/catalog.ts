/* Regras do catálogo do /dashboard (seções, status, validação e busca). Sem dependências de servidor. */

export const DASHBOARD_SECTIONS = [
  { id: "pendencias", label: "Pendências", icon: "list-checks", group: "Visão geral", description: "O que ainda depende de você ou de uma próxima etapa." },
  { id: "manuais", label: "Manuais e Design System", icon: "book-open", group: "Biblioteca", description: "Marca, design system, componentes, ícones, motion e regras de criação." },
  { id: "assets", label: "Assets da marca", icon: "image", group: "Biblioteca", description: "Logos, fotos, ilustrações, ícones e camadas prontos para usar." },
  { id: "site", label: "Site e tecnologia", icon: "globe", group: "Biblioteca", description: "Documentação do site, landing page, loja, vendas e propostas de tela." },
  { id: "planejamento", label: "Planejamento", icon: "map", group: "Produção", description: "Estratégia, planos de ação, pesquisa e calendário editorial." },
  { id: "campanhas", label: "Campanhas e publicações", icon: "megaphone", group: "Produção", description: "Anúncios, rastreamento e o que já foi ao ar no Instagram e no Facebook." },
  { id: "pecas", label: "Peças aprovadas", icon: "badge-check", group: "Produção", description: "Artes e vídeos finais renderizados, com o status de aprovação." },
  { id: "textos", label: "Copy e legendas", icon: "pen-line", group: "Produção", description: "Textos das artes, legendas vigentes e roteiros dos Stories." },
  { id: "curso", label: "Curso", icon: "graduation-cap", group: "Produção", description: "Roteiros, material de apoio, avaliações, vídeos das aulas e certificado." },
  { id: "decisoes", label: "Histórico de decisões", icon: "history", group: "Registro", description: "Todas as decisões numeradas do projeto, da mais recente à mais antiga." },
] as const;

export type DashboardSectionId = (typeof DASHBOARD_SECTIONS)[number]["id"];

export const ITEM_STATUS = {
  pendente: "Pendente",
  andamento: "Em andamento",
  confirmar: "A confirmar",
  vigente: "Vigente",
  aprovado: "Aprovado",
  publicado: "Publicado",
  referencia: "Referência",
  historico: "Histórico",
} as const;

export type ItemStatus = keyof typeof ITEM_STATUS;

/** A ordem aqui também é a ordem de exibição dentro de cada seção. */
export const SOURCES = {
  site: "Repositório do site",
  painel: "Painel local (Instagram e Facebook)",
  pastas: "Pastas do computador",
  artefatos: "Artefatos do Claude",
  drive: "Google Drive",
} as const;

export type SourceId = keyof typeof SOURCES;

/* `type` (e não `interface`) para o registro caber no Record<string, unknown> que o supabase-js espera. */
export type DashboardItem = {
  key: string;
  source: SourceId;
  section: DashboardSectionId;
  title: string;
  description: string;
  kind: string;
  status: ItemStatus;
  status_note: string;
  item_date: string | null;
  url: string | null;
  local_path: string | null;
  thumb_path: string | null;
  body: string;
  position: number;
  missing: boolean;
  checked_at: string;
  synced_at: string;
};

export type SyncItem = Omit<DashboardItem, "source" | "position" | "missing" | "checked_at" | "synced_at">;
export type SyncPayload = { source: SourceId; checkedAt: string; items: SyncItem[] };

export function getSection(id: string) {
  return DASHBOARD_SECTIONS.find((section) => section.id === id);
}

/* ---------- Validação do que o computador envia ---------- */

const MAX_ITEMS = 3000;
const KEY = /^[A-Za-z0-9_.:-]{1,160}$/;
/** Só site próprio (/caminho) ou https: nunca javascript:, file: ou //outro-site. */
const URL_ALLOWED = /^(https:\/\/|\/(?![/\\]))/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const THUMB_NAME = /^[a-f0-9]{16,64}\.(webp|jpg|png)$/;

const TEXT_LIMITS = { title: 300, description: 2000, kind: 120, status_note: 1000, body: 20000 } as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function parseItem(raw: unknown): SyncItem | string {
  if (!isRecord(raw)) return "não é um objeto";
  const { key, section, status } = raw;
  if (typeof key !== "string" || !KEY.test(key)) return "key inválida";
  if (typeof section !== "string" || !getSection(section)) return `seção desconhecida (${String(section)})`;
  if (typeof status !== "string" || !Object.hasOwn(ITEM_STATUS, status)) return `status desconhecido (${String(status)})`;

  const text = {} as Record<keyof typeof TEXT_LIMITS, string>;
  for (const [field, limit] of Object.entries(TEXT_LIMITS) as [keyof typeof TEXT_LIMITS, number][]) {
    const value = raw[field] ?? "";
    if (typeof value !== "string" || value.length > limit) return `${field} inválido ou com mais de ${limit} caracteres`;
    text[field] = value.trim();
  }
  if (!text.title) return "sem título";

  const optional = {} as Record<"item_date" | "url" | "local_path" | "thumb_path", string | null>;
  const checks = {
    item_date: isRealDate,
    url: (value: string) => URL_ALLOWED.test(value) && value.length <= 1000,
    local_path: (value: string) => value.length <= 500,
    thumb_path: (value: string) => THUMB_NAME.test(value),
  };
  for (const [field, isValid] of Object.entries(checks) as [keyof typeof checks, (value: string) => boolean][]) {
    const value = raw[field] ?? null;
    if (value !== null && (typeof value !== "string" || !isValid(value))) return `${field} inválido`;
    optional[field] = value as string | null;
  }

  return { key, section: section as DashboardSectionId, status: status as ItemStatus, ...text, ...optional };
}

export function parseSyncPayload(raw: unknown): { ok: true; payload: SyncPayload } | { ok: false; error: string } {
  if (!isRecord(raw)) return { ok: false, error: "Corpo inválido." };
  const { source, checkedAt, items } = raw;
  if (typeof source !== "string" || !Object.hasOwn(SOURCES, source)) return { ok: false, error: "Origem desconhecida." };
  if (typeof checkedAt !== "string" || Number.isNaN(Date.parse(checkedAt))) return { ok: false, error: "checkedAt inválido." };
  /* Lista vazia quase sempre é leitura que falhou: aceitar marcaria a origem inteira como "não encontrada". */
  if (!Array.isArray(items) || items.length === 0) return { ok: false, error: "Nenhum item enviado." };
  if (items.length > MAX_ITEMS) return { ok: false, error: `Mais de ${MAX_ITEMS} itens numa origem.` };

  const parsed: SyncItem[] = [];
  const seen = new Set<string>();
  for (const [index, rawItem] of items.entries()) {
    const item = parseItem(rawItem);
    if (typeof item === "string") return { ok: false, error: `Item ${index + 1}: ${item}.` };
    /* A chave começa pela origem: uma origem não sobrescreve registro de outra. */
    if (!item.key.startsWith(`${source}:`)) return { ok: false, error: `Item ${index + 1}: key deve começar com "${source}:".` };
    if (seen.has(item.key)) return { ok: false, error: `Item ${index + 1}: key repetida (${item.key}).` };
    seen.add(item.key);
    parsed.push(item);
  }
  return { ok: true, payload: { source: source as SourceId, checkedAt: new Date(checkedAt).toISOString(), items: parsed } };
}

/* ---------- Busca e resumo ---------- */

export type CatalogFilters = { q: string; status: ItemStatus | ""; kind: string; page: number };
type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseCatalogFilters(params: RawParams): CatalogFilters {
  const status = first(params.status);
  const page = Number(first(params.pagina));
  return {
    q: first(params.q).trim().slice(0, 80),
    status: Object.hasOwn(ITEM_STATUS, status) ? (status as ItemStatus) : "",
    kind: first(params.tipo).slice(0, 120),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Todas as palavras da busca precisam aparecer no item (sem diferenciar acento nem maiúscula). */
export function filterItems(items: readonly DashboardItem[], filters: Pick<CatalogFilters, "q" | "status" | "kind">): DashboardItem[] {
  const words = normalize(filters.q).split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (filters.status && item.status !== filters.status) return false;
    if (filters.kind && item.kind !== filters.kind) return false;
    if (!words.length) return true;
    const haystack = normalize(
      [item.title, item.description, item.kind, item.status_note, ITEM_STATUS[item.status], item.local_path ?? "", item.body].join(" "),
    );
    return words.every((word) => haystack.includes(word));
  });
}

const statusRank = ({ status }: DashboardItem) => (status === "vigente" ? 0 : status === "confirmar" ? 2 : status === "historico" ? 3 : 1);

/** Ordem de leitura: por origem e tipo, com o que vale agora na frente e o histórico no fim. Empate mantém a ordem da origem. */
export function arrangeItems(items: readonly DashboardItem[]): DashboardItem[] {
  const sources = Object.keys(SOURCES);
  const bySource = [...items].sort((a, b) => sources.indexOf(a.source) - sources.indexOf(b.source) || a.position - b.position);
  const kinds = [...new Set(bySource.map((item) => item.kind))].map((kind) =>
    bySource.filter((item) => item.kind === kind).sort((a, b) => statusRank(a) - statusRank(b)),
  );
  const onlyHistory = (group: readonly DashboardItem[]) => Number(group.every((item) => item.status === "historico"));
  return kinds.sort((a, b) => onlyHistory(a) - onlyHistory(b)).flat();
}

/** Pendência que saiu da lista de origem foi resolvida: não é um arquivo perdido. */
export const isResolved = (item: DashboardItem) => item.missing && item.section === "pendencias";

/** Pendências = tudo que está em aberto, em qualquer seção. */
export function sectionItems(items: readonly DashboardItem[], section: DashboardSectionId): DashboardItem[] {
  return section === "pendencias"
    ? items.filter((item) => !item.missing && (item.section === "pendencias" || item.status === "pendente"))
    : items.filter((item) => item.section === section);
}

export function summarizeSources(items: readonly DashboardItem[]) {
  return (Object.keys(SOURCES) as SourceId[]).map((id) => {
    const own = items.filter((item) => item.source === id);
    const checkedAt = own.reduce<string | null>(
      (latest, item) => (!item.missing && (!latest || Date.parse(item.checked_at) > Date.parse(latest)) ? item.checked_at : latest),
      null,
    );
    return { id, label: SOURCES[id], total: own.length, missing: own.filter((item) => item.missing).length, checkedAt };
  });
}
