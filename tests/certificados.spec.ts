/* Certificados: lógica pura, PDF e emissão/revogação contra um Supabase falso em memória. Sem navegador nem banco. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import QRCode from "qrcode";
import { evaluateEligibility, type EligibilityInput } from "../src/lib/certificates/eligibility";
import { summarizePending } from "../src/lib/certificates/pending-summary";
import { fitTextLines, QR_SIZE_PT, renderCertificatePdf } from "../src/lib/certificates/pdf";
import { formatWorkload } from "../src/lib/certificates/workload";
import { getCourse } from "../src/lib/content/courses";

const SLUG = "dificuldades-na-aprendizagem";
const LESSONS = getCourse(SLUG)!.modules.flatMap((module) => module.lessons.map((lesson) => lesson.code));
const NOW = Date.parse("2026-12-17T12:00:00Z");
/* 43 caracteres, como o token real: o tamanho do QR depende do tamanho do endereço. */
const VERIFICATION_URL = `https://saletebrocca.com/validar-certificado/${"Ab3_-".repeat(9).slice(0, 43)}`;
const LONG_NAME =
  "Maria Antonieta Conceição de Albuquerque Vasconcelos Figueiredo dos Santos Guimarães e Silva Bragança Neto";

const quiz = (id: string, kind: "module_quiz" | "lesson_quiz" | "final", passed: boolean, score = passed ? 90 : 50) => ({
  id,
  kind,
  module_number: kind === "final" ? null : 1,
  lesson_code: kind === "lesson_quiz" ? "M01_A02" : null,
  title: id,
  is_required: true,
  is_published: true,
  passing_score_percent: 70,
  attempts: [{ score_percent: score, passed }],
});

function input(overrides: Partial<EligibilityInput> = {}): EligibilityInput {
  return {
    enrollments: [{ status: "active", expiresAt: "2027-01-01T00:00:00Z" }],
    nowMs: NOW,
    requiredLessonCodes: LESSONS,
    completedLessonCodes: LESSONS,
    assessments: [quiz("Quiz 1", "module_quiz", true), quiz("Final", "final", true)],
    studentName: "Ana Lima",
    config: { enabled: true, workloadMinutes: 342 },
    ...overrides,
  };
}

const codes = (overrides: Partial<EligibilityInput>) =>
  evaluateEligibility(input(overrides)).pending.map((item) => item.code);

test("formatWorkload", () => {
  expect([333, 342, 300, 45, 305].map(formatWorkload)).toEqual(["5h33min", "5h42min", "5h", "45min", "5h05min"]);
});

test.describe("elegibilidade", () => {
  test("tudo feito: elegível, com a melhor nota da final", () => {
    const attempts = [75, 95].map((score_percent) => ({ score_percent, passed: true }));
    const final = { ...quiz("Final", "final", true), attempts };
    const result = evaluateEligibility(input({ assessments: [final] }));
    expect(result).toEqual({ eligible: true, pending: [], finalScore: 95 });
  });

  test("aula faltando", () => {
    const result = evaluateEligibility(input({ completedLessonCodes: LESSONS.slice(3) }));
    expect(result.eligible).toBe(false);
    expect(result.pending).toEqual([{ code: "lessons", message: `Faltam 3 de ${LESSONS.length} aulas.` }]);
  });

  test("quiz obrigatório sem tentativa ou abaixo da nota", () => {
    const missing = { ...quiz("Quiz 1", "module_quiz", false), attempts: [] };
    expect(codes({ assessments: [missing, quiz("Final", "final", true)] })).toEqual(["assessment"]);
    expect(codes({ assessments: [quiz("Quiz 1", "module_quiz", false), quiz("Final", "final", true)] })).toEqual([
      "assessment",
    ]);
    const optional = { ...missing, is_required: false };
    expect(codes({ assessments: [optional, quiz("Final", "final", true)] })).toEqual([]);
  });

  test("quiz de aula publicado e obrigatório entra nas pendências, com o rótulo da aula", () => {
    const lessonQuiz = { ...quiz("Transtornos específicos da aprendizagem", "lesson_quiz", false), attempts: [] };
    const result = evaluateEligibility(input({ assessments: [lessonQuiz, quiz("Final", "final", true)] }));
    expect(result.pending).toEqual([
      {
        code: "assessment",
        message: "Falta aprovação em “Quiz da aula 1.2 — Transtornos específicos da aprendizagem” (nota mínima: 70%).",
        group: "lesson_quiz",
      },
    ]);
    expect(codes({ assessments: [quiz("Aula", "lesson_quiz", true), quiz("Final", "final", true)] })).toEqual([]);
  });

  test("quiz de aula não publicado não trava o certificado; publicado é obrigatório mesmo marcado como opcional", () => {
    const base = { ...quiz("Aula", "lesson_quiz", false), attempts: [] };
    const final = quiz("Final", "final", true);
    expect(codes({ assessments: [{ ...base, is_published: false }, final] })).toEqual([]);
    expect(codes({ assessments: [{ ...base, is_required: false }, final] })).toEqual(["assessment"]);
    /* O quiz de módulo opcional continua opcional. */
    const optionalModule = { ...quiz("Módulo", "module_quiz", false), attempts: [], is_required: false };
    expect(codes({ assessments: [optionalModule, final] })).toEqual([]);
  });

  test("pendências de quiz de aula vêm marcadas para a tela juntá-las", () => {
    const pending = evaluateEligibility(
      input({ assessments: [{ ...quiz("Aula", "lesson_quiz", false), attempts: [] }, quiz("Final", "final", false)] }),
    ).pending;
    expect(pending.map((item) => item.group)).toEqual(["lesson_quiz", undefined]);
  });

  test("mais de 5 quizzes de aula pendentes viram uma linha só; até 5 aparecem um a um", () => {
    const lessonQuizzes = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        ...quiz(`Aula ${index}`, "lesson_quiz", false),
        lesson_code: `M01_A${String(index + 1).padStart(2, "0")}`,
        attempts: [],
      }));
    const pendingFor = (count: number) =>
      evaluateEligibility(input({ assessments: [...lessonQuizzes(count), quiz("Final", "final", false)] })).pending;

    expect(summarizePending(pendingFor(5))).toHaveLength(6);
    const grouped = summarizePending(pendingFor(21));
    expect(grouped).toHaveLength(2);
    expect(grouped[0].message).toContain("Final");
    expect(grouped[1].message).toContain("Faltam 21 quizzes de aula.");
  });

  test("sem avaliação final publicada ninguém é elegível; marcada opcional continua obrigatória", () => {
    expect(codes({ assessments: [] })).toEqual(["final_unavailable"]);
    expect(codes({ assessments: [{ ...quiz("Final", "final", true), is_published: false }] })).toEqual([
      "final_unavailable",
    ]);
    expect(codes({ assessments: [{ ...quiz("Final", "final", false), is_required: false }] })).toEqual(["assessment"]);
  });

  test("matrícula ausente, vencida ou reembolsada", () => {
    expect(codes({ enrollments: [] })).toEqual(["enrollment"]);
    expect(codes({ enrollments: [{ status: "active", expiresAt: "2026-01-01T00:00:00Z" }] })).toEqual(["enrollment"]);
    expect(codes({ enrollments: [{ status: "refunded", expiresAt: null }] })).toEqual(["enrollment"]);
  });

  test("reemissão aceita vencida, mas não reembolsada, estornada ou cancelada", () => {
    const allowExpiredEnrollment = true;
    expect(codes({ allowExpiredEnrollment, enrollments: [{ status: "active", expiresAt: "2026-01-01" }] })).toEqual([]);
    for (const status of ["refunded", "chargeback", "canceled"]) {
      expect(codes({ allowExpiredEnrollment, enrollments: [{ status, expiresAt: null }] })).toEqual(["enrollment"]);
    }
  });

  test("nome vazio e configuração desligada", () => {
    expect(codes({ studentName: "  " })).toEqual(["name"]);
    expect(codes({ config: { enabled: false, workloadMinutes: 342 } })).toEqual(["not_available"]);
    expect(codes({ config: { enabled: true, workloadMinutes: null } })).toEqual(["not_available"]);
  });
});

test.describe("PDF", () => {
  for (const [file, studentName] of [
    ["curto", "Ana Lima"],
    ["longo", LONG_NAME],
  ]) {
    test(`nome ${file}: 1 página A4 paisagem, menor que o limite do bucket`, async ({}, testInfo) => {
      const bytes = await renderCertificatePdf({
        studentName,
        courseTitle: "Dificuldades na Aprendizagem",
        instructorName: "Maria Salete Brocca Denoni",
        contentSummary: getCourse(SLUG)!
          .modules.map((module) => module.title)
          .join("; "),
        workloadMinutes: 342,
        issuedAt: new Date("2026-12-17T02:00:00Z"),
        certificateNumber: "SB-DA-000001",
        verificationUrl: VERIFICATION_URL,
      });
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      expect(doc.getPage(0).getWidth()).toBeCloseTo(841.89, 1);
      expect(doc.getPage(0).getHeight()).toBeCloseTo(595.28, 1);
      expect(doc.getTitle()).toBe("Certificado de conclusão — Dificuldades na Aprendizagem");
      expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
      /* Amostra para conferência visual; um projeto só, para não gravar o mesmo arquivo em paralelo. */
      if (!["tablet", "mobile"].includes(testInfo.project.name)) {
        const directory = path.join(process.cwd(), "test-results", "certificados");
        mkdirSync(directory, { recursive: true });
        writeFileSync(path.join(directory, `certificado-nome-${file}.pdf`), bytes);
      }
    });
  }

  test("textos absurdos continuam numa página só", async () => {
    const bytes = await renderCertificatePdf({
      studentName: `${LONG_NAME} ${LONG_NAME} ${LONG_NAME}`,
      courseTitle: "Dificuldades na Aprendizagem da Leitura, da Escrita e da Matemática na Idade Escolar e na Vida Adulta",
      instructorName: "Maria Salete Brocca Denoni",
      contentSummary: "Condições relacionadas à aprendizagem; ".repeat(50),
      workloadMinutes: 100_000,
      issuedAt: new Date(NOW),
      certificateNumber: "SB-DA-CURSO-99999999999",
      verificationUrl: VERIFICATION_URL,
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
  });

  test("as fontes têm todos os caracteres impressos", () => {
    const printed = "º•—…“”çãõâêôáéíóúàüÇÃÕÂÊÔÁÉÍÓÚÀÜñ";
    for (const file of ["NotoSans-Regular", "NotoSans-Bold", "NotoSans-Black", "Martel-Regular", "Martel-Light"]) {
      const font = fontkit.create(readFileSync(`src/lib/certificates/fonts/${file}.ttf`));
      const missing = Array.from(printed).filter((char) => !font.hasGlyphForCodePoint(char.codePointAt(0)!));
      expect(missing, file).toEqual([]);
    }
  });

  test("fitTextLines nunca passa da largura nem de duas linhas", () => {
    const measure = (text: string, size: number) => text.length * size * 0.6;
    const sizes = { single: [36, 30, 24], double: [24, 20, 18] };
    for (const name of ["Ana Lima", LONG_NAME, "A".repeat(400), `${LONG_NAME} ${LONG_NAME} ${LONG_NAME}`]) {
      const { lines, size } = fitTextLines(name, measure, 900, sizes);
      expect(lines.length).toBeLessThanOrEqual(2);
      expect(lines.join(" ")).toBe(name);
      for (const line of lines) expect(measure(line, size)).toBeLessThanOrEqual(900.001);
    }
    expect(fitTextLines("Ana Lima", measure, 900, sizes)).toEqual({ lines: ["Ana Lima"], size: 36 });
    expect(fitTextLines(LONG_NAME, measure, 900, sizes).lines).toHaveLength(2);
  });

  test("módulo do QR impresso tem pelo menos 0,5 mm", () => {
    const { modules } = QRCode.create(VERIFICATION_URL, { errorCorrectionLevel: "M" });
    expect(((QR_SIZE_PT / modules.size) * 25.4) / 72).toBeGreaterThanOrEqual(0.5);
  });
});

/* ---- Emissão e revogação com um Supabase falso ---------------------------------------------------------------- */

type Row = Record<string, unknown>;

function fakeSupabase() {
  const tables: Record<string, Row[]> = {
    certificates: [],
    enrollments: [{ id: "e1", user_id: "u1", course_slug: SLUG, status: "active", expires_at: null, order_id: "o1" }],
    lesson_progress: LESSONS.map((lesson_code) => ({ user_id: "u1", course_slug: SLUG, lesson_code })),
    assessments: [{ ...quiz("final-1", "final", true), course_slug: SLUG }],
    assessment_attempts: [{ user_id: "u1", assessment_id: "final-1", score_percent: 88, passed: true }],
    profiles: [{ id: "u1", full_name: "Ana Lima" }],
    site_settings: [{ key: "certificado_dificuldades_na_aprendizagem", value: { enabled: true, workload_minutes: 342 } }],
    admin_audit_logs: [],
  };
  const files = new Set<string>();
  const hooks: { beforeCertificateInsert?: () => void } = {};
  let sequence = 0;

  function from(table: string) {
    const filters: Array<(row: Row) => boolean> = [];
    let write: (() => { data: Row[]; error: { code: string } | null }) | null = null;
    let columns: string[] | null = null;
    const matching = () => tables[table].filter((row) => filters.every((filter) => filter(row)));
    /* Devolve só as colunas pedidas, como o PostgREST: é o que o teste de vazamento confere. */
    const project = (row: Row) =>
      columns ? Object.fromEntries(columns.map((column) => [column, row[column]])) : { ...row };
    const run = () => {
      const { data, error } = write ? write() : { data: matching(), error: null };
      return { data: data.map(project), error };
    };
    const one = () => {
      const { data, error } = run();
      return Promise.resolve({ data: error ? null : (data[0] ?? null), error });
    };
    const builder = {
      select: (list: string) => ((columns = list.split(",").map((column) => column.trim())), builder),
      order: () => builder,
      limit: () => builder,
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), builder),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), builder),
      insert(row: Row) {
        write = () => {
          if (table === "certificates") {
            hooks.beforeCertificateInsert?.();
            const clash = tables.certificates.some(
              (other) => other.status === "issued" && other.user_id === row.user_id && other.course_slug === row.course_slug,
            );
            if (clash) return { data: [], error: { code: "23505" } };
          }
          const saved = table === "certificates" ? { status: "issued", revoked_by: null, ...row } : { ...row };
          tables[table].push(saved);
          return { data: [saved], error: null };
        };
        return builder;
      },
      update(patch: Row) {
        write = () => {
          const rows = matching();
          rows.forEach((row) => Object.assign(row, patch));
          return { data: rows.map((row) => ({ ...row })), error: null };
        };
        return builder;
      },
      upsert(row: Row) {
        write = () => {
          let saved = tables[table].find((other) => other.order_id === row.order_id);
          if (saved) Object.assign(saved, row);
          else tables[table].push((saved = { ...row, user_id: "u1" }));
          return { data: [{ ...saved }], error: null };
        };
        return builder;
      },
      single: one,
      maybeSingle: one,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return builder;
  }

  return {
    tables,
    files,
    hooks,
    from,
    rpc: async () => ({ data: (sequence += 1), error: null }),
    storage: {
      from: () => ({
        upload: async (file: string) => (files.add(file), { error: null }),
        remove: async (names: string[]) => (names.forEach((name) => files.delete(name)), { error: null }),
        createSignedUrl: async (file: string) => ({ data: { signedUrl: `signed:${file}` }, error: null }),
      }),
    },
  };
}

test.describe("emissão e revogação", () => {
  const env = { ...process.env };
  let db: ReturnType<typeof fakeSupabase>;
  let issue: typeof import("../src/lib/certificates/issue");
  let revoke: typeof import("../src/lib/certificates/revoke");
  let kiwify: typeof import("../src/lib/kiwify/supabase-store");
  const stubbed: string[] = [];

  /* `server-only` e o cliente de serviço são trocados no cache de módulos antes de carregar quem os usa. */
  function stub(specifier: string, exports: unknown) {
    const id = require.resolve(specifier);
    require.cache[id] = { id, filename: id, loaded: true, exports } as unknown as NodeJS.Module;
    stubbed.push(id);
  }

  /* O worker é compartilhado com outros specs: ninguém pode ficar preso ao cliente falso, nem o contrário. */
  function forgetModules() {
    for (const id of Object.keys(require.cache)) {
      if (/src[\\/]lib[\\/](certificates|kiwify)[\\/]/.test(id)) delete require.cache[id];
    }
  }

  test.beforeAll(() => {
    forgetModules();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "teste";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "teste";
    stub("server-only", {});
    stub("../src/lib/supabase/admin.ts", { createSupabaseAdminClient: () => db });
    issue = require("../src/lib/certificates/issue");
    revoke = require("../src/lib/certificates/revoke");
    kiwify = require("../src/lib/kiwify/supabase-store");
  });
  test.afterAll(() => {
    stubbed.forEach((id) => delete require.cache[id]);
    forgetModules();
    process.env = env;
  });
  test.beforeEach(() => {
    db = fakeSupabase();
  });

  const admin = { id: "a1", email: "admin@saletebrocca.com" };
  const actions = () => db.tables.admin_audit_logs.map((row) => row.action);
  async function issued() {
    const result = await issue.ensureCertificate("u1", SLUG);
    if (result.status !== "issued") throw new Error(JSON.stringify(result));
    return result.certificate;
  }

  test("emite uma vez, sem expor campos privados", async () => {
    const first = await issued();
    expect(first.certificate_number).toBe("SB-DA-000001");
    expect((await issued()).id).toBe(first.id);
    expect(db.tables.certificates).toHaveLength(1);
    expect(db.tables.certificates[0]).toMatchObject({ final_score: 88, pdf_storage_path: `u1/${first.id}.pdf` });
    expect([...db.files]).toEqual([`u1/${first.id}.pdf`]);
    expect(actions()).toEqual(["certificate.issued"]);
    const again = await issue.ensureCertificate("u1", SLUG);
    expect(JSON.stringify(again)).not.toMatch(/token|storage_path|final_score|revoked_by/);
  });

  test("corrida: quem perde apaga o próprio PDF e devolve o que já existe", async () => {
    db.hooks.beforeCertificateInsert = () => {
      db.hooks.beforeCertificateInsert = undefined;
      db.tables.certificates.push({ id: "outro", user_id: "u1", course_slug: SLUG, status: "issued" });
    };
    expect((await issued()).id).toBe("outro");
    expect(db.files.size).toBe(0);
  });

  test("download: só o dono e só enquanto válido", async () => {
    const { id } = await issued();
    const realId = "11111111-1111-4111-8111-111111111111";
    db.tables.certificates[0].id = realId;
    expect(await issue.getCertificateDownloadUrl(realId, "u1", "download")).toEqual({
      ok: true,
      url: `signed:u1/${id}.pdf`,
    });
    expect(await issue.getCertificateDownloadUrl(realId, "u2", "inline")).toEqual({ ok: false, reason: "not-found" });
    await revoke.revokeCertificate({ certificateId: realId, reason: "erro no nome", actor: admin });
    expect(await issue.getCertificateDownloadUrl(realId, "u1", "inline")).toEqual({ ok: false, reason: "not-found" });
  });

  test("revogação do painel exige motivo e não é desfeita sozinha", async () => {
    const { id } = await issued();
    expect((await revoke.revokeCertificate({ certificateId: id, reason: " x ", actor: admin })).ok).toBe(false);
    expect(await revoke.revokeCertificate({ certificateId: id, reason: "erro no nome", actor: admin })).toEqual({
      ok: true,
    });
    expect(await issue.ensureCertificate("u1", SLUG)).toEqual({ status: "unavailable", reason: "revoked" });
    expect(db.tables.certificates).toHaveLength(1);
  });

  test("reemissão: matrícula vencida vale, nome atual, aponta para o antigo", async () => {
    const { id } = await issued();
    db.tables.enrollments[0].expires_at = "2020-01-01T00:00:00Z";
    db.tables.profiles[0].full_name = "Ana  Lima Souza ";
    const result = await revoke.reissueCertificate({ certificateId: id, reason: "nome corrigido", actor: admin });
    expect(result).toMatchObject({ status: "issued", certificate: { student_name_snapshot: "Ana Lima Souza" } });
    expect(db.tables.certificates.map((row) => row.status)).toEqual(["revoked", "issued"]);
    expect(db.tables.certificates[1].replaces_certificate_id).toBe(id);
    expect(actions()).toEqual(["certificate.issued", "certificate.revoked", "certificate.reissued"]);
  });

  test("reemissão sem elegibilidade mantém o certificado antigo", async () => {
    const { id } = await issued();
    db.tables.lesson_progress.pop();
    const result = await revoke.reissueCertificate({ certificateId: id, reason: "nome corrigido", actor: admin });
    expect(result.status).toBe("pending");
    expect(db.tables.certificates.map((row) => row.status)).toEqual(["issued"]);
  });

  test("reembolso na Kiwify revoga; compra repetida devolvida não", async () => {
    await issued();
    const refund = (orderId: string) =>
      kiwify.createSupabaseKiwifyStore().revokeEnrollment({
        orderId,
        courseSlug: SLUG,
        status: "refunded",
        email: "ana@exemplo.com",
        productId: null,
      });

    expect(await refund("o2")).toBe(1);
    expect(db.tables.certificates[0].status).toBe("issued");

    expect(await refund("o1")).toBe(1);
    expect(db.tables.certificates[0]).toMatchObject({
      status: "revoked",
      revoked_by: null,
      revocation_reason: "Matrícula reembolsada pela Kiwify",
    });
    expect(db.tables.admin_audit_logs.at(-1)).toMatchObject({ admin_id: null, admin_email: "sistema" });
    expect(await issue.ensureCertificate("u1", SLUG)).toMatchObject({ status: "pending" });

    /* Comprou de novo: revogação automática não bloqueia. */
    db.tables.enrollments.push({ user_id: "u1", course_slug: SLUG, status: "active", expires_at: null });
    expect((await issued()).certificate_number).toBe("SB-DA-000002");
  });
});
