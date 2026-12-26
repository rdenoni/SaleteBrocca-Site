import { expect, test } from "@playwright/test";
import { describeSessionRows, findRevokedRow, revokeSessions, sessionRowKey } from "../src/lib/admin/session-revoke";

/* "Encerrar sessão" no painel: as linhas só são marcadas como encerradas se o Supabase Auth encerrou de fato. */

type Db = Parameters<typeof revokeSessions>[0];
type Result = { data: number | null; error: { code: string; message: string } | null };

function fakeDb(row: { user_id: string | null; auth_session_id: string | null }, rpcResult: Result) {
  const calls: { rpc: unknown[]; updates: [string, string][] } = { rpc: [], updates: [] };
  const db = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update: () => ({
        eq: async (column: string, value: string) => {
          calls.updates.push([column, value]);
          return { error: null };
        },
      }),
    }),
    rpc: async (_name: string, args: unknown) => {
      calls.rpc.push(args);
      return rpcResult;
    },
  };
  return { db: db as unknown as Db, calls };
}

const ROW = { user_id: "user-1", auth_session_id: "sess-1" };

test("erro no RPC: nada é marcado como encerrado e o erro é devolvido", async () => {
  const { db, calls } = fakeDb(ROW, { data: null, error: { code: "42883", message: "function does not exist" } });
  const outcome = await revokeSessions(db, "row-1", false);
  expect(outcome.status).toBe("error");
  expect(outcome.message).toContain("Falha ao encerrar");
  expect(outcome.ended).toBeNull();
  expect(calls.updates).toEqual([]);
});

test("encerrar uma sessão manda o id dela e marca todas as linhas dela", async () => {
  const { db, calls } = fakeDb(ROW, { data: 1, error: null });
  const outcome = await revokeSessions(db, "row-1", false);
  expect(outcome.status).toBe("ok");
  expect(calls.rpc).toEqual([{ p_user_id: "user-1", p_session_id: "sess-1" }]);
  expect(calls.updates).toEqual([["auth_session_id", "sess-1"]]);
});

test("registro antigo (sem auth_session_id) só encerra com Encerrar todas", async () => {
  const { db, calls } = fakeDb({ user_id: "user-1", auth_session_id: null }, { data: 3, error: null });
  const refused = await revokeSessions(db, "row-1", false);
  expect(refused.status).toBe("error");
  expect(calls.rpc).toEqual([]);
  const outcome = await revokeSessions(db, "row-1", true);
  expect(outcome.message).toContain("Todas as sessões");
  expect(calls.rpc).toEqual([{ p_user_id: "user-1" }]);
  expect(calls.updates).toEqual([["user_id", "user-1"]]);
});

test("cada IP ou aparelho da sessão tem a própria linha", () => {
  const key = sessionRowKey("sess-1", "203.0.113.1", "Chrome · Windows");
  expect(sessionRowKey("sess-1", "203.0.113.1", "Chrome · Windows")).toBe(key);
  expect(sessionRowKey("sess-1", "203.0.113.2", "Chrome · Windows")).not.toBe(key);
  expect(sessionRowKey("sess-1", "203.0.113.1", "Edge · Windows")).not.toBe(key);
  expect(sessionRowKey("sess-2", "203.0.113.1", "Chrome · Windows")).not.toBe(key);
});

test("a conferência de sessão encerrada olha a sessão inteira, não a linha do IP atual", async () => {
  const filters: [string, string][] = [];
  const query = {
    eq: (column: string, value: string) => {
      filters.push([column, value]);
      return query;
    },
    limit: async () => ({ data: [{ id: "row-1" }], error: null }),
  };
  const db = { from: () => ({ select: () => query }) } as unknown as Db;
  const { data } = await findRevokedRow(db, "sess-1");
  expect(data).toHaveLength(1);
  expect(filters).toEqual([
    ["auth_session_id", "sess-1"],
    ["status", "revoked"],
  ]);
});

test("painel: só a linha mais recente fica online e o encerramento vale para todas", () => {
  const now = Date.parse("2026-01-01T12:00:00Z");
  const row = (id: string, authSession: string | null, status: "active" | "revoked" = "active") => ({
    id,
    auth_session_id: authSession,
    status,
    last_seen_at: "2026-01-01T11:59:00Z",
  });
  const rows = describeSessionRows(
    [row("a", "s1"), row("b", "s1"), row("c", "s2"), row("d", "s2", "revoked"), row("e", null), row("f", null)],
    now,
  );
  expect(rows.map((item) => [item.id, item.status, item.latest])).toEqual([
    ["a", "active", true],
    ["b", "idle", false],
    ["c", "revoked", true],
    ["d", "revoked", false],
    ["e", "active", true],
    ["f", "active", true],
  ]);
});
