import { enrollmentGrantsAccess } from "../content/enrollment-access";

/* Compra repetida: o aluno pagou pelo curso quando já tinha acesso válido a ele (link direto da Kiwify, ou sem entrar
   na conta). O site não consegue impedir esse caso; o painel mostra para o reembolso ser feito logo. */

/** Colunas de `enrollments` que a conferência usa. */
export interface EnrollmentAccessRow {
  email: string;
  user_id: string | null;
  course_slug: string;
  status: string;
  source: string;
  order_id: string;
  expires_at: string | null;
  created_at: string;
}

export interface RepeatPurchaseOrder {
  source: string;
  orderId: string;
  createdAt: string;
}

export interface RepeatPurchase {
  email: string;
  courseSlug: string;
  /** Acessos válidos do aluno a este curso, do mais antigo ao mais recente. */
  orders: readonly RepeatPurchaseOrder[];
  /** Pedido pago mais recente: é ele que deve ser reembolsado (o acesso continua pelos outros). */
  refundOrderId: string;
}

const PAID_SOURCES: ReadonlySet<string> = new Set(["kiwify", "hotmart"]);
/* Compra feita a menos disto do fim do acesso anterior é renovação, não repetição: reembolsar cancelaria a extensão. */
const RENEWAL_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

/** Fim do acesso que as linhas já davam (Infinity quando alguma não vence). */
function coveredUntil(rows: readonly EnrollmentAccessRow[]): number {
  return Math.max(...rows.map((row) => (row.expires_at ? Date.parse(row.expires_at) : Number.POSITIVE_INFINITY)));
}

/** Uma linha por aluno e curso em que houve pagamento depois de já existir outro acesso válido. */
export function findRepeatPurchases(rows: readonly EnrollmentAccessRow[], nowMs: number = Date.now()): RepeatPurchase[] {
  const groups = new Map<string, EnrollmentAccessRow[]>();
  for (const row of rows) {
    if (!enrollmentGrantsAccess({ status: row.status, expiresAt: row.expires_at }, nowMs)) continue;
    const key = `${row.user_id ?? row.email.toLowerCase()}|${row.course_slug}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const repeats: RepeatPurchase[] = [];
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    /* O primeiro acesso nunca é repetição (uma liberação manual feita depois da compra também não). Limite conhecido:
       a matrícula ainda sem conta (user_id nulo) com e-mail diferente do atual da conta fica em outro grupo. */
    const repeatedPaid = sorted.filter(
      (row, index) =>
        index > 0 &&
        PAID_SOURCES.has(row.source) &&
        coveredUntil(sorted.slice(0, index)) - Date.parse(row.created_at) > RENEWAL_WINDOW_MS,
    );
    const refund = repeatedPaid[repeatedPaid.length - 1];
    if (!refund) continue;
    repeats.push({
      email: refund.email,
      courseSlug: refund.course_slug,
      orders: sorted.map((row) => ({ source: row.source, orderId: row.order_id, createdAt: row.created_at })),
      refundOrderId: refund.order_id,
    });
  }
  return repeats;
}
