import { expect, test } from "@playwright/test";
import { certificateJourneyPercent, moduleProgress, summarizeActivity } from "../src/lib/student-summary";

test.describe("painel do início: cálculos", () => {
  test("progresso por módulo conta só as aulas do módulo", () => {
    const modules = [
      { number: 0, title: "A", lessons: [{ code: "M00_A01" }, { code: "M00_A02" }] },
      { number: 1, title: "B", lessons: [{ code: "M01_A01" }, { code: "M01_A02" }, { code: "M01_A03" }] },
      { number: 2, title: "C", lessons: [] },
    ];
    expect(moduleProgress(modules, ["M00_A01", "M00_A02", "M01_A02", "X"])).toEqual([
      { number: 0, title: "A", completed: 2, total: 2, percent: 100 },
      { number: 1, title: "B", completed: 1, total: 3, percent: 33 },
      { number: 2, title: "C", completed: 0, total: 0, percent: 0 },
    ]);
  });

  test("atividade: últimos 7 dias e conclusão mais recente, ignorando datas inválidas", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    expect(
      summarizeActivity(["2026-12-17T10:00:00Z", "2026-12-12T13:00:00Z", "2026-12-01T10:00:00Z", "inválida"], now),
    ).toEqual({ lastWeek: 2, lastCompletedAt: "2026-12-17T10:00:00.000Z" });
    expect(summarizeActivity([], now)).toEqual({ lastWeek: 0, lastCompletedAt: null });
  });
});

test.describe("painel do início: caminho até o certificado", () => {
  const base = { completedLessons: 0, totalLessons: 21, passedAssessments: 0, totalAssessments: 0, issued: false };

  test("aulas e avaliações aprovadas contam passos iguais", () => {
    expect(certificateJourneyPercent({ ...base, completedLessons: 3 })).toBe(14);
    expect(certificateJourneyPercent({ ...base, completedLessons: 21, totalAssessments: 9, passedAssessments: 3 })).toBe(80);
  });

  test("100% só com o certificado emitido; curso sem aulas fica em 0", () => {
    expect(certificateJourneyPercent({ ...base, completedLessons: 21 })).toBe(99);
    expect(certificateJourneyPercent({ ...base, issued: true })).toBe(100);
    expect(certificateJourneyPercent({ ...base, totalLessons: 0 })).toBe(0);
  });
});
