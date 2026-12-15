import { expect, test } from "@playwright/test";
import { findRepeatPurchases, type EnrollmentAccessRow } from "../src/lib/admin/repeat-purchases";
import { stillValidFilter } from "../src/lib/content/enrollment-access";

/* Compra repetida: o painel avisa quando o aluno pagou por um curso que já tinha (dados fictícios). */

const NOW = Date.parse("2026-12-15T12:00:00Z");
const COURSE = "dificuldades-na-aprendizagem";

function row(overrides: Partial<EnrollmentAccessRow>): EnrollmentAccessRow {
  return {
    email: "aluna@exemplo.com",
    user_id: "u1",
    course_slug: COURSE,
    status: "active",
    source: "kiwify",
    order_id: "PED-1",
    expires_at: "2028-12-02T00:00:00.000Z",
    created_at: "2026-12-02T19:45:00+00:00",
    ...overrides,
  };
}

test("dois pedidos pagos válidos do mesmo curso: avisa e manda reembolsar o mais recente", () => {
  const repeats = findRepeatPurchases(
    [row({ order_id: "PED-2", created_at: "2026-12-10T10:00:00+00:00" }), row({ order_id: "PED-1" })],
    NOW,
  );
  expect(repeats).toHaveLength(1);
  expect(repeats[0].refundOrderId).toBe("PED-2");
  expect(repeats[0].orders.map((order) => order.orderId)).toEqual(["PED-1", "PED-2"]);
});

test("acesso liberado no painel e compra depois: avisa e aponta o pedido pago", () => {
  const repeats = findRepeatPurchases(
    [row({ source: "manual", order_id: "manual-1", expires_at: null }), row({ order_id: "PED-9", created_at: "2026-12-12T08:00:00+00:00" })],
    NOW,
  );
  expect(repeats.map((item) => item.refundOrderId)).toEqual(["PED-9"]);
});

test("sem conta ligada ainda: agrupa pelo e-mail", () => {
  const repeats = findRepeatPurchases(
    [row({ user_id: null }), row({ user_id: null, email: "Aluna@Exemplo.com", order_id: "PED-2", created_at: "2026-12-11T00:00:00+00:00" })],
    NOW,
  );
  expect(repeats).toHaveLength(1);
});

test("não avisa quando não houve pagamento repetido", () => {
  const cases: EnrollmentAccessRow[][] = [
    // Só uma compra.
    [row({})],
    // A segunda compra já foi reembolsada.
    [row({}), row({ order_id: "PED-2", status: "refunded", created_at: "2026-12-10T00:00:00+00:00" })],
    // O primeiro acesso venceu e o aluno comprou de novo.
    [row({ expires_at: "2026-12-01T00:00:00.000Z", created_at: "2024-11-30T00:00:00+00:00" }), row({ order_id: "PED-2" })],
    // Renovação: comprou de novo a menos de 90 dias do fim do acesso anterior.
    [row({ expires_at: "2027-01-10T00:00:00.000Z", created_at: "2025-01-10T00:00:00+00:00" }), row({ order_id: "PED-2", created_at: "2026-12-12T00:00:00+00:00" })],
    // Compra e depois uma liberação manual (o aluno pagou uma vez só).
    [row({}), row({ source: "manual", order_id: "manual-1", created_at: "2026-12-10T00:00:00+00:00" })],
    // Alunos diferentes.
    [row({}), row({ user_id: "u2", email: "outra@exemplo.com", order_id: "PED-2" })],
  ];
  for (const rows of cases) expect(findRepeatPurchases(rows, NOW)).toEqual([]);
});

test("filtro do banco conta só matrículas sem prazo ou ainda no prazo", () => {
  expect(stillValidFilter(new Date(NOW))).toBe("expires_at.is.null,expires_at.gt.2026-12-15T12:00:00.000Z");
});
