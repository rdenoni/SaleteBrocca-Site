import "server-only";
import { adminDatabaseReady } from "@/lib/admin/certificates";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isResolved, type DashboardItem, type SyncPayload } from "./catalog";
import { DEMO_ITEMS } from "./demo";

const THUMBS_BUCKET = "dashboard-thumbs";
const READ_PAGE = 1000;
const WRITE_BATCH = 500;
const SIGNED_URL_SECONDS = 60 * 60;

export type CatalogResult = { items: readonly DashboardItem[]; error: string | null };

const readError = "Não foi possível ler o catálogo agora. Nada foi perdido: recarregue a página em instantes.";

/* shortcut: lê o catálogo inteiro e filtra na memória, bom até uns 5 mil itens; acima disso, filtrar no banco. */
export async function loadCatalog(mode: "live" | "demo"): Promise<CatalogResult> {
  if (mode === "demo") return { items: DEMO_ITEMS, error: null };
  if (!adminDatabaseReady(mode)) return { items: [], error: "Banco não configurado neste ambiente (SUPABASE_SERVICE_ROLE_KEY)." };

  const admin = createSupabaseAdminClient();
  const items: DashboardItem[] = [];
  for (let from = 0; ; from += READ_PAGE) {
    const { data, error } = await admin
      .from("dashboard_items")
      .select("*")
      .order("position")
      .order("key")
      .range(from, from + READ_PAGE - 1);
    if (error) {
      console.error("dashboard: leitura do catálogo falhou", error.message);
      return { items: [], error: readError };
    }
    items.push(...data.filter((item) => !isResolved(item)));
    if (data.length < READ_PAGE) return { items, error: null };
  }
}

/** URLs temporárias das miniaturas. Falha aqui só tira a imagem: o item continua listado. */
export async function signThumbs(items: readonly DashboardItem[]): Promise<ReadonlyMap<string, string>> {
  const paths = [...new Set(items.flatMap((item) => (item.thumb_path ? [item.thumb_path] : [])))];
  if (!paths.length) return new Map();
  const { data, error } = await createSupabaseAdminClient().storage.from(THUMBS_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) {
    console.error("dashboard: assinatura das miniaturas falhou", error.message);
    return new Map();
  }
  return new Map(data.flatMap((entry) => (entry.path && entry.signedUrl ? [[entry.path, entry.signedUrl] as const] : [])));
}

/** Endereços de envio só das miniaturas que o bucket ainda não tem. O nome é o hash do conteúdo: arquivo igual não sobe de novo. */
export async function prepareThumbUploads(names: readonly string[]): Promise<Record<string, string>> {
  const bucket = createSupabaseAdminClient().storage.from(THUMBS_BUCKET);
  const existing = new Set<string>();
  for (let offset = 0; ; offset += READ_PAGE) {
    const { data, error } = await bucket.list("", { limit: READ_PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    data.forEach((file) => existing.add(file.name));
    if (data.length < READ_PAGE) break;
  }
  const uploads = await Promise.all(
    names
      .filter((name) => !existing.has(name))
      .map(async (name) => {
        const { data, error } = await bucket.createSignedUploadUrl(name);
        if (error) throw new Error(error.message);
        return [name, data.signedUrl] as const;
      }),
  );
  return Object.fromEntries(uploads);
}

/** Grava uma origem inteira. O que não veio nesta lista fica marcado como não encontrado; nada é apagado. */
export async function saveSource({ source, checkedAt, items }: SyncPayload): Promise<{ saved: number; missing: number }> {
  const admin = createSupabaseAdminClient();
  const syncedAt = new Date().toISOString();
  const rows: DashboardItem[] = items.map((item, position) => ({
    ...item,
    source,
    position,
    missing: false,
    checked_at: checkedAt,
    synced_at: syncedAt,
  }));
  for (let from = 0; from < rows.length; from += WRITE_BATCH) {
    const { error } = await admin.from("dashboard_items").upsert(rows.slice(from, from + WRITE_BATCH), { onConflict: "key" });
    if (error) throw new Error(error.message);
  }
  const { data, error } = await admin
    .from("dashboard_items")
    .update({ missing: true })
    .eq("source", source)
    .lt("synced_at", syncedAt)
    .select("key");
  if (error) throw new Error(error.message);
  return { saved: rows.length, missing: data.length };
}
