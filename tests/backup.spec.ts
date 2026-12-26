import { expect, test } from "@playwright/test";
import {
  backupKeyChangeRefusal,
  backupKeyGenerateRefusal,
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
} from "../src/lib/admin/backup-crypto";
import {
  BACKUP_TABLES,
  readBackupTables,
  readUserBackup,
  restoreBackupTables,
  type PageableQuery,
} from "../src/lib/admin/backup-tables";

/* Backup criptografado: leitura completa ou nada, arquivos antigos e a chave (dados e chaves fictícios). */

const KEY = "chave-ficticia-de-teste-v1";

/* Banco falso: como o PostgREST, devolve no máximo `cap` linhas, mesmo que peçam mais. */
function fakeSelect(rowsByTable: Record<string, unknown[]>, options: { cap?: number; fail?: string } = {}) {
  const orders: Record<string, string[]> = {};
  const select = (table: string) => {
    const columns: string[] = [];
    orders[table] = columns;
    const query: PageableQuery = {
      eq: () => query,
      order: (column) => {
        columns.push(column);
        return query;
      },
      range: async (from, to) =>
        table === options.fail
          ? { data: null, error: { message: "permission denied" } }
          : { data: (rowsByTable[table] ?? []).slice(from, Math.min(to + 1, from + (options.cap ?? 1000))), error: null },
    };
    return query;
  };
  return { select, orders };
}

const rows = (count: number) => Array.from({ length: count }, (_, id) => ({ id }));

test("erro em qualquer tabela cancela o backup inteiro", async () => {
  const { select } = fakeSelect({ profiles: rows(3) }, { fail: "assessment_attempts" });
  await expect(readBackupTables(select)).rejects.toThrow(/Backup cancelado.*assessment_attempts.*permission denied/);
});

test("erro em qualquer tabela cancela o backup de um usuário", async () => {
  const { select } = fakeSelect({}, { fail: "lesson_notes" });
  await expect(readUserBackup(select, "u1")).rejects.toThrow(/lesson_notes/);
});

test("lê todas as linhas mesmo com o banco limitando a página, ordenando pela chave primária", async () => {
  const { select, orders } = fakeSelect({ leads: rows(2500) }, { cap: 400 });
  const { tables, rowsCount } = await readBackupTables(select);
  expect(tables.leads).toEqual(rows(2500));
  expect(rowsCount).toBe(2500);
  expect(Object.keys(tables)).toEqual(Object.keys(BACKUP_TABLES));
  expect(orders.lesson_progress).toEqual(["user_id", "course_slug", "lesson_code"]);
  expect(orders.site_settings).toEqual(["key"]);
});

/* Gerado pelo código v1 original, antes da mudança. */
const V1: EncryptedBackupEnvelope = {
  format: "salete-brocca-backup-v1",
  algorithm: "aes-256-gcm",
  instanceFingerprint: "1295eff0b7866c38",
  createdAt: "2026-12-26T19:23:21.886Z",
  ivBase64: "5K/uANLevMhgJsQF",
  authTagBase64: "GQHV2shrafJYAaMBi7yhxQ==",
  ciphertextBase64: "THmaBP8WAvef8PtN//eD6PsCGOSLIniFYkJqfDZDnAhAAWMuaoj1FmBqkfByzOVAAjsGo0JoBswT+eveMw==",
  sha256: "b73e11047982dbbb5a4e76ea2bb596bd75b46284c4753524393d6d6778f5d750",
};

function withSupabaseUrl<T>(url: string, run: () => T): T {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous;
  }
}

test("arquivo v1 continua abrindo no projeto de origem", () => {
  const plain = withSupabaseUrl("https://exemplo-antigo.supabase.co", () => decryptBackupPayload(V1, KEY));
  expect(JSON.parse(plain).tables.leads).toEqual([{ id: "a", name: "Ana ç" }]);
});

test("arquivo v2 abre em outro projeto Supabase, e só com a mesma chave", () => {
  const envelope = withSupabaseUrl("https://exemplo-antigo.supabase.co", () => encryptBackupPayload('{"a":1}', KEY));
  expect(envelope.format).toBe("salete-brocca-backup-v2");
  withSupabaseUrl("https://exemplo-novo.supabase.co", () => {
    expect(decryptBackupPayload(envelope, KEY)).toBe('{"a":1}');
    expect(() => decryptBackupPayload(envelope, "outra-chave-ficticia-123")).toThrow(/Chave incorreta/);
  });
});

/* Destino falso da restauração: guarda o que foi gravado e falha nas tabelas pedidas. */
function fakeTarget(options: { users?: string[]; fail?: string[] } = {}) {
  const written: Record<string, unknown[]> = {};
  return {
    written,
    listUserIds: async () => new Set(options.users ?? []),
    upsert: async (table: string, data: unknown[]) => {
      if (options.fail?.includes(table)) return { error: { message: "violação de chave" } };
      written[table] = data;
      return { error: null };
    },
  };
}

test("restauração devolve as tabelas que falharam e segue com as demais", async () => {
  const target = fakeTarget({ fail: ["leads", "podcasts"] });
  const { restoredRows, failed } = await restoreBackupTables(
    { articles: rows(2), leads: rows(3), podcasts: rows(1), blocked_ips: rows(1), certificates: rows(4) },
    target,
  );
  expect(failed.map((item) => item.table)).toEqual(["podcasts", "leads"]);
  expect(restoredRows).toBe(3);
  expect(Object.keys(target.written)).toEqual(["articles", "blocked_ips"]);
});

test("restauração zera contas que não existem no destino e não traz as chaves de integração", async () => {
  const target = fakeTarget({ users: ["existe"] });
  const leads = [{ converted_user_id: "existe" }, { converted_user_id: "sumiu" }];
  await restoreBackupTables(
    {
      site_settings: [{ key: "integration_secrets" }, { key: "hero", updated_by: "sumiu" }],
      leads,
      blocked_ips: [{ blocked_by: "sumiu" }],
    },
    target,
  );
  expect(target.written.site_settings).toEqual([{ key: "hero", updated_by: null }]);
  expect(target.written.leads).toEqual([{ converted_user_id: "existe" }, { converted_user_id: null }]);
  expect(target.written.blocked_ips).toEqual([{ blocked_by: null }]);
  expect(leads[1].converted_user_id).toBe("sumiu");
});

test("sem conseguir ler as contas, nada é gravado", async () => {
  const target = { ...fakeTarget(), listUserIds: () => Promise.reject(new Error("sem acesso")) };
  await expect(
    restoreBackupTables({ articles: rows(1), leads: [{ converted_user_id: "u" }] }, target),
  ).rejects.toThrow("sem acesso");
  expect(target.written).toEqual({});
});

test("trocar ou limpar uma chave de backup salva exige confirmação", () => {
  expect(backupKeyChangeRefusal("enc:v1:ilegivel", false)).toMatch(/ilegíveis/);
  expect(backupKeyChangeRefusal("enc:v1:qualquer", true)).toBeNull();
  expect(backupKeyChangeRefusal(undefined, false)).toBeNull();
});

test("Gerar não substitui uma chave de backup existente", () => {
  expect(backupKeyGenerateRefusal("chave-da-netlify", undefined)).toMatch(/Netlify/);
  // Valor salvo, mesmo que já não dê para abrir com a chave do servidor.
  expect(backupKeyGenerateRefusal(undefined, "enc:v1:ilegivel")).toMatch(/Nada foi alterado/);
  expect(backupKeyGenerateRefusal(" ", undefined)).toBeNull();
});
