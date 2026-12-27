interface OrderRow {
  customerEmail: string;
  productName: string;
  status: string;
  occurredAt: string;
}

/* Pagos mesmo que depois estornados: o pendente antigo não pode voltar após um reembolso. */
const WAS_PAID: ReadonlySet<string> = new Set(["paid", "refunded", "chargeback"]);

const key = (row: OrderRow) => `${row.customerEmail.trim().toLowerCase()}\n${row.productName.trim().toLowerCase()}`;

/** Tira o pedido pendente quando a mesma pessoa, depois dele, pagou outro pedido do mesmo produto. */
export function hideSupersededPending<T extends OrderRow>(rows: readonly T[]): T[] {
  const paid = rows.filter((row) => row.customerEmail.trim() && WAS_PAID.has(row.status));
  return rows.filter(
    (row) =>
      row.status !== "pending" ||
      !paid.some((other) => key(other) === key(row) && Date.parse(other.occurredAt) >= Date.parse(row.occurredAt)),
  );
}
