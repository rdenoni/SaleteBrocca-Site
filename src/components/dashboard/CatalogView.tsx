import { ExternalLink, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import cms from "@/app/admin/(panel)/cms.module.css";
import { ITEM_STATUS, SOURCES, type CatalogFilters, type DashboardItem, type ItemStatus } from "@/lib/dashboard/catalog";
import { CopyButton } from "./CopyButton";
import styles from "./dashboard.module.css";

export const PAGE_SIZE = 60;

const dayFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const momentFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
export const formatMoment = (iso: string) => momentFormat.format(new Date(iso));

/** O link do Claude só abre para quem é dono do artefato; melhor avisar do que parecer quebrado. */
const PRIVATE_LINK_NOTE: Partial<Record<DashboardItem["source"], string>> = {
  artefatos: "Abre só na sua conta do Claude",
  drive: "Abre com a sua conta do Google",
};

export function StatusPill({ status }: { status: ItemStatus }) {
  return (
    <span className={styles.status} data-status={status}>
      {ITEM_STATUS[status]}
    </span>
  );
}

export function ErrorNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className={`${cms.feedback} ${cms.feedbackErr} ${styles.notice}`}>
      <TriangleAlert size={18} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function ItemCard({ item, thumb }: { item: DashboardItem; thumb?: string }) {
  const linkNote = PRIVATE_LINK_NOTE[item.source];
  return (
    <li className={styles.item} data-missing={item.missing || undefined}>
      {thumb ? (
        // URL assinada e temporária: o otimizador de imagens do Next não se aplica.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" loading="lazy" decoding="async" className={styles.thumb} />
      ) : null}
      <div className={styles.itemBody}>
        <div className={styles.itemHead}>
          <h3 className={styles.itemTitle}>{item.title}</h3>
          <StatusPill status={item.status} />
        </div>
        {item.missing ? (
          <p className={styles.missing}>Não foi encontrado na última sincronização. Pode ter sido movido, renomeado ou apagado.</p>
        ) : null}
        {item.description ? <p className={styles.itemText}>{item.description}</p> : null}
        {item.status_note ? <p className={styles.itemNote}>{item.status_note}</p> : null}
        <p className={styles.itemMeta}>
          {item.item_date ? <span>{dayFormat.format(new Date(`${item.item_date}T00:00:00Z`))}</span> : null}
          <span>{SOURCES[item.source]}</span>
          {item.url && linkNote ? <span>{linkNote}</span> : null}
        </p>
        {item.body ? (
          <details className={styles.details}>
            <summary>Ver texto completo</summary>
            <p className={styles.bodyText}>{item.body}</p>
            <CopyButton text={item.body} label="Copiar texto" about={item.title} />
          </details>
        ) : null}
        {item.local_path ? <code className={styles.path}>{item.local_path}</code> : null}
        {item.url || item.local_path ? (
          <div className={styles.actions}>
            {item.url ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer" className={cms.miniBtn} aria-label={`Abrir: ${item.title}`}>
                <ExternalLink size={14} aria-hidden="true" />
                <span>Abrir</span>
              </a>
            ) : null}
            {item.local_path ? <CopyButton text={item.local_path} label="Copiar caminho" about={item.title} /> : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** Itens agrupados por tipo, na ordem em que vieram da origem. */
export function ItemGroups({ items, thumbs }: { items: readonly DashboardItem[]; thumbs: ReadonlyMap<string, string> }) {
  const kinds = [...new Set(items.map((item) => item.kind))];
  return kinds.map((kind) => {
    const own = items.filter((item) => item.kind === kind);
    const visual = own.some((item) => item.thumb_path && thumbs.has(item.thumb_path));
    return (
      <section key={kind} className={cms.panel} aria-label={kind || "Outros"}>
        <h2 className={cms.panelTitle}>{kind || "Outros"}</h2>
        <ul className={visual ? styles.grid : styles.list}>
          {own.map((item) => (
            <ItemCard key={item.key} item={item} thumb={item.thumb_path ? thumbs.get(item.thumb_path) : undefined} />
          ))}
        </ul>
      </section>
    );
  });
}

export function FilterBar({ action, filters, kinds, placeholder }: { action: string; filters: CatalogFilters; kinds?: readonly string[]; placeholder: string }) {
  return (
    <form method="get" action={action} className={cms.toolbar} role="search">
      <input type="search" name="q" className={cms.searchInput} defaultValue={filters.q} maxLength={80} placeholder={placeholder} aria-label={placeholder} />
      {kinds && kinds.length > 1 ? (
        <select name="tipo" className={cms.filterSelect} defaultValue={filters.kind} aria-label="Filtrar por tipo">
          <option value="">Todos os tipos</option>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      ) : null}
      <select name="status" className={cms.filterSelect} defaultValue={filters.status} aria-label="Filtrar por status">
        <option value="">Todos os status</option>
        {Object.entries(ITEM_STATUS).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <button type="submit" className={cms.primaryBtn}>
        <Search size={16} aria-hidden="true" />
        <span>Buscar</span>
      </button>
    </form>
  );
}

/** `end`: repetição no fim da lista, só quando há mais de uma página. */
export function Pager({ action, filters, total, end }: { action: string; filters: CatalogFilters; total: number; end?: boolean }) {
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (end && last === 1) return null;
  const page = Math.min(filters.page, last);
  const href = (target: number) => {
    const query = new URLSearchParams();
    if (filters.q) query.set("q", filters.q);
    if (filters.kind) query.set("tipo", filters.kind);
    if (filters.status) query.set("status", filters.status);
    if (target > 1) query.set("pagina", String(target));
    return query.size ? `${action}?${query}` : action;
  };
  return (
    <nav className={styles.pager} aria-label={end ? "Paginação, fim da lista" : "Paginação"}>
      <span>
        {total} {total === 1 ? "item" : "itens"} · página {page} de {last}
      </span>
      {page > 1 ? (
        <Link href={href(page - 1)} className={cms.secondaryBtn}>
          Anterior
        </Link>
      ) : null}
      {page < last ? (
        <Link href={href(page + 1)} className={cms.secondaryBtn}>
          Próxima
        </Link>
      ) : null}
    </nav>
  );
}

export function pageOf(items: readonly DashboardItem[], page: number): DashboardItem[] {
  const last = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const start = (Math.min(page, last) - 1) * PAGE_SIZE;
  return items.slice(start, start + PAGE_SIZE);
}
