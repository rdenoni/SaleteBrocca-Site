import type { Metadata } from "next";
import { notFound } from "next/navigation";
import cms from "@/app/admin/(panel)/cms.module.css";
import { ErrorNotice, FilterBar, ItemGroups, pageOf, Pager } from "@/components/dashboard/CatalogView";
import { DASHBOARD_HOME } from "@/lib/admin/admin-paths";
import { requireAdmin } from "@/lib/admin/auth";
import { arrangeItems, filterItems, getSection, parseCatalogFilters, sectionItems } from "@/lib/dashboard/catalog";
import { loadCatalog, signThumbs } from "@/lib/dashboard/store";

type Props = {
  params: Promise<{ secao: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: getSection((await params).secao)?.label ?? "Biblioteca do projeto" };
}

export default async function DashboardSectionPage({ params, searchParams }: Props) {
  const section = getSection((await params).secao);
  if (!section) notFound();

  const action = `${DASHBOARD_HOME}/${section.id}`;
  const session = await requireAdmin(action);
  const filters = parseCatalogFilters(await searchParams);
  const { items, error } = await loadCatalog(session.mode);
  const own = arrangeItems(sectionItems(items, section.id));
  const results = filterItems(own, filters);
  const shown = pageOf(results, filters.page);
  const thumbs = session.mode === "live" && shown.length ? await signThumbs(shown) : new Map<string, string>();
  const kinds = [...new Set(own.map((item) => item.kind).filter(Boolean))];

  return (
    <div className={cms.stack}>
      <header className={cms.headerCard}>
        <h1 className={cms.title}>{section.label}</h1>
        <p className={cms.subtitle}>{section.description}</p>
        <FilterBar action={action} filters={filters} kinds={kinds} placeholder={`Buscar em ${section.label}`} />
      </header>

      {error ? (
        <ErrorNotice>{error}</ErrorNotice>
      ) : (
        <>
          <Pager action={action} filters={filters} total={results.length} />
          {shown.length ? (
            <>
              <ItemGroups items={shown} thumbs={thumbs} />
              <Pager action={action} filters={filters} total={results.length} end />
            </>
          ) : (
            <p className={cms.feedback}>{own.length ? "Nenhum item encontrado para este filtro." : "Nenhum item nesta seção ainda."}</p>
          )}
        </>
      )}
    </div>
  );
}
