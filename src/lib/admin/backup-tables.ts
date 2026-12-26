/* Leitura e restauração das tabelas do backup. Sem "server-only" para o teste importar; o cliente do banco vem de fora. */
import type { Database } from "@/types/database";

/* PostgREST limita as linhas por resposta (padrão 1000): pedimos em páginas. */
const PAGE_SIZE = 1000;

/* Tabela -> chave primária (ordem estável entre as páginas; conferida nas migrations). */
export const BACKUP_TABLES = {
  profiles: ["id"],
  user_roles: ["user_id", "role"],
  enrollments: ["id"],
  transactions: ["id"],
  kiwify_events: ["id"],
  hotmart_events: ["id"],
  leads: ["id"],
  support_tickets: ["id"],
  support_messages: ["id"],
  user_sessions: ["id"],
  blocked_ips: ["id"],
  site_settings: ["key"],
  hero_slides: ["id"],
  testimonials: ["id"],
  articles: ["id"],
  podcasts: ["id"],
  lesson_progress: ["user_id", "course_slug", "lesson_code"],
  lesson_notes: ["user_id", "course_slug", "lesson_code"],
  lesson_videos: ["course_slug", "lesson_code"],
  calcom_bookings: ["id"],
  calcom_webhook_events: ["id"],
  admin_emails: ["id"],
  admin_audit_logs: ["id"],
  certificates: ["id"],
  assessments: ["id"],
  assessment_questions: ["id"],
  assessment_attempts: ["id"],
} as const satisfies Partial<Record<keyof Database["public"]["Tables"], readonly string[]>>;

export type BackupTableName = keyof typeof BACKUP_TABLES;

export interface PageableQuery {
  eq(column: string, value: string): PageableQuery;
  order(column: string): PageableQuery;
  range(from: number, to: number): PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
}

export type SelectTable = (table: BackupTableName) => PageableQuery;

/* shortcut: paginação por offset; escrita durante a exportação pode pular (exclusão) ou repetir (inclusão) uma linha.
   Trocar por paginação por chave (ou um dump do Postgres) se o volume/tráfego crescer. */
async function fetchAllRows(table: BackupTableName, query: () => PageableQuery): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (;;) {
    let page = query();
    for (const column of BACKUP_TABLES[table]) page = page.order(column);
    const { data, error } = await page.range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error || !data) {
      throw new Error(`Backup cancelado: falha ao ler a tabela ${table} (${error?.message ?? "sem dados"}).`);
    }
    if (data.length === 0) return rows;
    rows.push(...data);
  }
}

export async function readBackupTables(select: SelectTable) {
  const tables: Record<string, unknown[]> = {};
  let rowsCount = 0;
  for (const table of Object.keys(BACKUP_TABLES) as BackupTableName[]) {
    tables[table] = await fetchAllRows(table, () => select(table));
    rowsCount += tables[table].length;
  }
  return { tables, rowsCount };
}

export async function readUserBackup(select: SelectTable, userId: string) {
  const read = (table: BackupTableName, column = "user_id") =>
    fetchAllRows(table, () => select(table).eq(column, userId));
  const [profiles, roles, enrollments, lessonProgress, lessonNotes] = await Promise.all([
    read("profiles", "id"),
    read("user_roles"),
    read("enrollments"),
    read("lesson_progress"),
    read("lesson_notes"),
  ]);
  return { profile: profiles[0] ?? null, roles, enrollments, lessonProgress, lessonNotes };
}

/* Restauração: só o conteúdo do site, os leads e os IPs bloqueados. */
const RESTORABLE_TABLES = [
  "site_settings",
  "hero_slides",
  "testimonials",
  "articles",
  "podcasts",
  "leads",
  "blocked_ips",
] as const satisfies readonly BackupTableName[];

export type RestorableTableName = (typeof RESTORABLE_TABLES)[number];

/* Colunas que apontam para auth.users, que não vai no backup. */
const USER_COLUMNS: Partial<Record<RestorableTableName, string>> = {
  site_settings: "updated_by",
  leads: "converted_user_id",
  blocked_ips: "blocked_by",
};

export interface RestoreTarget {
  /** Contas que existem no projeto de destino; deve lançar erro se não conseguir ler. */
  listUserIds(): Promise<ReadonlySet<string>>;
  upsert(table: RestorableTableName, rows: unknown[]): PromiseLike<{ error: { message: string } | null }>;
}

export async function restoreBackupTables(tables: Record<string, unknown[]>, target: RestoreTarget) {
  const rowsOf = (table: RestorableTableName) => {
    const rows = Array.isArray(tables[table]) ? (tables[table] as Record<string, unknown>[]) : [];
    // As chaves de integração não voltam: estão seladas pela chave do projeto de origem e sobrescreveriam as atuais.
    return table === "site_settings" ? rows.filter((row) => row.key !== "integration_secrets") : rows;
  };

  // Lido antes de qualquer gravação: se falhar, nada muda no banco.
  const hasUserRefs = RESTORABLE_TABLES.some((table) => {
    const column = USER_COLUMNS[table];
    return column !== undefined && rowsOf(table).some((row) => row[column]);
  });
  const userIds = hasUserRefs ? await target.listUserIds() : new Set<string>();

  let restoredRows = 0;
  const failed: { table: RestorableTableName; message: string }[] = [];
  for (const table of RESTORABLE_TABLES) {
    const column = USER_COLUMNS[table];
    let rows = rowsOf(table);
    if (column) {
      rows = rows.map((row) =>
        row[column] && !userIds.has(String(row[column])) ? { ...row, [column]: null } : row,
      );
    }
    if (rows.length === 0) continue;
    const { error } = await target.upsert(table, rows);
    if (error) failed.push({ table, message: error.message });
    else restoredRows += rows.length;
  }
  return { restoredRows, failed };
}
