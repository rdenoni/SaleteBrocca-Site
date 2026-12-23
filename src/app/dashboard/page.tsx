import Link from "next/link";
import cms from "@/app/admin/(panel)/cms.module.css";
import { ErrorNotice, FilterBar, formatMoment, ItemGroups, pageOf, Pager } from "@/components/dashboard/CatalogView";
import styles from "@/components/dashboard/dashboard.module.css";
import { DASHBOARD_HOME } from "@/lib/admin/admin-paths";
import { requireAdmin } from "@/lib/admin/auth";
import { arrangeItems, DASHBOARD_SECTIONS, filterItems, parseCatalogFilters, sectionItems, summarizeSources } from "@/lib/dashboard/catalog";
import { loadCatalog, signThumbs } from "@/lib/dashboard/store";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DashboardPage({ searchParams }: Props) {
  const session = await requireAdmin(DASHBOARD_HOME);
  const filters = parseCatalogFilters(await searchParams);
  const { items, error } = await loadCatalog(session.mode);

  const searching = Boolean(filters.q || filters.status);
  const results = searching ? arrangeItems(filterItems(items, filters)) : [];
  const shown = pageOf(results, filters.page);
  const thumbs = session.mode === "live" && shown.length ? await signThumbs(shown) : new Map<string, string>();
  const sources = summarizeSources(items);

  return (
    <div className={cms.stack}>
      <header className={cms.headerCard}>
        <h1 className={cms.title}>Biblioteca do projeto</h1>
        <p className={cms.subtitle}>
          Manuais, design system, planejamento, campanhas, peças aprovadas, textos e decisões, com o status e o lugar de
          cada arquivo.
        </p>
        <FilterBar action={DASHBOARD_HOME} filters={filters} placeholder="Buscar em toda a biblioteca" />
      </header>

      {session.mode === "demo" ? (
        <p role="status" className={cms.feedback}>
          Modo demonstração: os itens abaixo são exemplos. Conecte o Supabase para ver o catálogo real.
        </p>
      ) : null}
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      {!error && items.length === 0 ? (
        <p role="status" className={cms.feedback}>
          O catálogo ainda está vazio. No computador do projeto, abra <strong>01 ATUALIZAR DASHBOARD.bat</strong> para
          enviar a primeira lista.
        </p>
      ) : null}

      {searching && !error ? (
        <>
          <Pager action={DASHBOARD_HOME} filters={filters} total={results.length} />
          {shown.length ? (
            <>
              <ItemGroups items={shown} thumbs={thumbs} />
              <Pager action={DASHBOARD_HOME} filters={filters} total={results.length} end />
            </>
          ) : (
            <p className={cms.feedback}>Nenhum item encontrado para esta busca.</p>
          )}
        </>
      ) : null}

      {!searching && items.length ? (
        <>
          <section aria-label="Seções">
            <ul className={styles.sections}>
              {DASHBOARD_SECTIONS.map((section) => (
                <li key={section.id}>
                  <Link href={`${DASHBOARD_HOME}/${section.id}`} className={styles.sectionCard}>
                    <span className={styles.sectionCount}>{sectionItems(items, section.id).length}</span>
                    <strong className={styles.itemTitle}>{section.label}</strong>
                    <span className={styles.itemText}>{section.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className={cms.panel} aria-label="Atualização por origem">
            <h2 className={cms.panelTitle}>Atualização por origem</h2>
            <ul className={styles.list}>
              {sources.map((source) => (
                <li key={source.id} className={styles.sourceRow}>
                  <strong className={styles.itemTitle}>{source.label}</strong>
                  <span className={styles.itemMeta}>
                    <span>
                      {source.total} {source.total === 1 ? "item" : "itens"}
                    </span>
                    {source.missing ? <span className={styles.missing}>{source.missing} não encontrado(s)</span> : null}
                    <span>{source.checkedAt ? `Conferido em ${formatMoment(source.checkedAt)}` : "Ainda não sincronizado"}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </div>
  );
}
