import { expect, test } from "@playwright/test";
import { isCleanupDue, sessionRetentionCutoff } from "../src/lib/admin/session-retention";

/* Retenção de registros de acesso: no mínimo 6 meses corridos, Marco Civil da Internet art. 15. */

test("o limite de retenção fica 6 meses corridos antes de agora", () => {
  const now = Date.parse("2026-12-16T12:00:00.000Z");
  expect(sessionRetentionCutoff(now)).toBe("2026-06-16T12:00:00.000Z");
});

test("6 meses corridos valem mais que 180 dias (nunca guarda menos que o mínimo legal)", () => {
  const now = Date.parse("2026-12-16T12:00:00.000Z");
  expect(Date.parse(sessionRetentionCutoff(now))).toBeLessThan(now - 180 * 24 * 60 * 60 * 1000);
});

test("a limpeza roda na primeira vez e só de novo depois do intervalo", () => {
  const hour = 60 * 60 * 1000;
  const now = Date.parse("2026-12-16T12:00:00.000Z");
  expect(isCleanupDue(0, now, hour)).toBe(true);
  expect(isCleanupDue(now - hour + 1, now, hour)).toBe(false);
  expect(isCleanupDue(now - hour, now, hour)).toBe(true);
});
