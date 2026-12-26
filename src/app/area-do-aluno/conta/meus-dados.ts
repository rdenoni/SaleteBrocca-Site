/* Direitos do titular (LGPD) na Minha conta: montagem do arquivo "Baixar meus dados" e texto do pedido de exclusão.
   Funções puras (sem banco), para testar sem servidor. */

export const DELETION_SUBJECT = "Pedido de exclusão de conta (LGPD)";
export const DELETION_SUCCESS = "Pedido enviado. A Encarregada responde em até 15 dias pelo seu e-mail.";

export function exportFilename(now: Date): string {
  return `meus-dados-saletebrocca-${now.toISOString().slice(0, 10)}.json`;
}

export function deletionRequestBody(email: string, now: Date): string {
  const when = now.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long", timeStyle: "short" });
  return [
    "A pessoa titular pediu a exclusão da conta pela área do aluno.",
    `E-mail da conta: ${email}`,
    `Pedido feito em: ${when} (${now.toISOString()})`,
    "Nada foi apagado automaticamente: a exclusão é feita pelo painel, em Usuários.",
  ].join("\n");
}

type Row = Record<string, unknown>;

function pick(row: Row, keys: readonly string[]): Row {
  return Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));
}

/* Só estes campos saem: o restante (notas internas, etiquetas, status do CRM, taxas) é da operação, não do aluno. */
const LEAD_FIELDS = [
  "id", "name", "email", "whatsapp", "source", "utm", "consent_at", "consent_version", "created_at", "updated_at",
] as const;
const TRANSACTION_FIELDS = [
  "id", "platform", "order_id", "customer_name", "customer_email", "product_name", "course_slug",
  "gross_amount_cents", "currency", "status", "occurred_at", "created_at",
] as const;
const TICKET_FIELDS = ["id", "ticket_number", "subject", "category", "status", "created_at", "updated_at"] as const;
const MESSAGE_FIELDS = ["id", "ticket_id", "sender_type", "body", "created_at"] as const;
/* Sem `session_key` (identificador interno). */
const SESSION_FIELDS = [
  "id", "status", "ip_address", "user_agent", "device_label", "city", "region", "country", "latitude", "longitude",
  "last_seen_at", "created_at",
] as const;

/* Só as colunas que o aluno pode ler nas migrations: sem nota interna, hash, caminho do PDF nem gabarito. */
const CERTIFICATE_FIELDS = [
  "id", "course_slug", "certificate_number", "status", "issued_at", "workload_minutes", "student_name_snapshot",
  "course_title_snapshot", "revoked_at",
] as const;
const ATTEMPT_FIELDS = [
  "id", "assessment_id", "answers", "correct_count", "question_count", "score_percent", "passed", "submitted_at",
] as const;

/* A busca por e-mail é `ilike` (trata `_` e `%` como curinga): o filtro exato aqui garante que só a linha dele passa. */
export function ownLeads(rows: readonly Row[], email: string): Row[] {
  const wanted = email.trim().toLowerCase();
  return rows
    .filter((row) => typeof row.email === "string" && row.email.trim().toLowerCase() === wanted)
    .map((row) => pick(row, LEAD_FIELDS));
}

/* Compras achadas por user_id e por e-mail: une sem repetir a mesma linha. */
export function ownTransactions(...groups: readonly (readonly Row[])[]): Row[] {
  const byId = new Map<unknown, Row>();
  for (const row of groups.flat()) byId.set(row.id, row);
  return [...byId.values()].map((row) => pick(row, TRANSACTION_FIELDS));
}

export interface PersonalDataSources {
  profile: Row | null;
  enrollments: readonly Row[];
  lessonProgress: readonly Row[];
  lessonNotes: readonly Row[];
  certificates: readonly Row[];
  assessmentAttempts: readonly Row[];
  transactions: readonly (readonly Row[])[];
  leads: readonly Row[];
  supportTickets: readonly Row[];
  supportMessages: readonly Row[];
  /** `user_sessions` do próprio aluno (registro de acessos: IP, dispositivo, localização). */
  sessions: readonly Row[];
}

export function buildPersonalDataExport(email: string, data: PersonalDataSources, now: Date) {
  return {
    exportedAt: now.toISOString(),
    email: email.trim().toLowerCase(),
    profile: data.profile,
    enrollments: data.enrollments,
    lessonProgress: data.lessonProgress,
    lessonNotes: data.lessonNotes,
    certificates: data.certificates.map((row) => pick(row, CERTIFICATE_FIELDS)),
    assessmentAttempts: data.assessmentAttempts.map((row) => pick(row, ATTEMPT_FIELDS)),
    transactions: ownTransactions(...data.transactions),
    leads: ownLeads(data.leads, email),
    supportTickets: data.supportTickets.map((row) => pick(row, TICKET_FIELDS)),
    supportMessages: data.supportMessages.map((row) => pick(row, MESSAGE_FIELDS)),
    accessSessions: data.sessions.map((row) => pick(row, SESSION_FIELDS)),
  };
}
