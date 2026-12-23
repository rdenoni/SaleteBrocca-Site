import type { DashboardItem } from "./catalog";

/* Exemplos fictícios do modo demonstração. O repositório é público: nunca coloque aqui dados reais do projeto. */

const base = {
  source: "painel",
  description: "",
  status_note: "",
  item_date: null,
  url: null,
  local_path: null,
  thumb_path: null,
  body: "",
  missing: false,
  checked_at: "2026-01-02T12:00:00.000Z",
  synced_at: "2026-01-02T12:00:00.000Z",
} as const;

export const DEMO_ITEMS: readonly DashboardItem[] = [
  { ...base, key: "painel:demo-1", section: "pendencias", kind: "Publicação", status: "pendente", title: "Exemplo: revisar a legenda", description: "Item fictício de pendência.", position: 0 },
  { ...base, key: "site:demo-2", source: "site", section: "manuais", kind: "Marca", status: "vigente", title: "Exemplo: manual da marca", description: "Documento fictício com link interno.", url: "/biblioteca", item_date: "2026-01-01", position: 1 },
  { ...base, key: "pastas:demo-3", source: "pastas", section: "planejamento", kind: "Estratégia", status: "historico", title: "Exemplo: plano de ação", local_path: "D:\\exemplo\\plano-de-acao.pdf", item_date: "2026-01-01", position: 2 },
  { ...base, key: "painel:demo-4", section: "pecas", kind: "Feed", status: "aprovado", title: "Exemplo: arte do feed", description: "Peça fictícia aprovada.", status_note: "Decisão de exemplo", position: 3 },
  { ...base, key: "painel:demo-5", section: "textos", kind: "Legendas", status: "vigente", title: "Exemplo: legenda", body: "Texto fictício da legenda.\n\n#exemplo", position: 4 },
  { ...base, key: "drive:demo-6", source: "drive", section: "assets", kind: "Logos", status: "referencia", title: "Exemplo: pasta que sumiu", missing: true, position: 5 },
];
