import { expect, test } from "@playwright/test";
import { hideSupersededPending } from "../src/lib/admin/finance-pending";

const row = (status: string, hour: number, email = "a@x.com", productName = "Curso") => ({
  status,
  customerEmail: email,
  productName,
  occurredAt: `2026-12-02T${hour}:00:00Z`,
});
const statuses = (rows: ReturnType<typeof row>[]) => hideSupersededPending(rows).map((r) => r.status);

test("Financeiro: pendente some quando a mesma pessoa paga depois", () => {
  expect(statuses([row("paid", 16), row("pending", 15)])).toEqual(["paid"]);
  expect(statuses([row("paid", 16, " A@X.com "), row("pending", 15)])).toEqual(["paid"]);
  expect(statuses([row("refunded", 16), row("pending", 15)])).toEqual(["refunded"]);
});

test("Financeiro: pendente fica sem pagamento posterior do mesmo produto e pessoa", () => {
  expect(statuses([row("pending", 15)])).toEqual(["pending"]);
  expect(statuses([row("pending", 17), row("paid", 16)])).toEqual(["pending", "paid"]);
  expect(statuses([row("paid", 16, "b@x.com"), row("pending", 15)])).toEqual(["paid", "pending"]);
  expect(statuses([row("paid", 16, "a@x.com", "Outro"), row("pending", 15)])).toEqual(["paid", "pending"]);
});
