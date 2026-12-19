/* Dados do aluno que o cabeçalho público mostra (menu da conta e sino). Módulo sem "server-only": o formato é
   compartilhado entre a rota /api/aluno/resumo e o componente do cabeçalho. */

export type StudentNotificationKind = "support" | "purchase";

export interface StudentNotification {
  id: string;
  kind: StudentNotificationKind;
  title: string;
  href: string;
  /** Data real do evento (ISO 8601). */
  at: string;
}

export interface StudentSummary {
  name: string;
  initials: string;
  email: string | undefined;
  /** Cursos distintos com matrícula ativa. */
  courseCount: number;
  /** Slugs dos cursos com matrícula ativa: a página de venda troca a compra por "Acessar meu curso". */
  courseSlugs: readonly string[];
  /** Da mais recente para a mais antiga. */
  notifications: readonly StudentNotification[];
}

/** Primeiro nome para a saudação: o do cadastro ou, sem ele, o início do e-mail (maria.silva@ → "Maria"). */
export function formatGreetingName(name?: string, email?: string): string | undefined {
  const fromName = name?.trim().split(/\s+/)[0];
  if (fromName) return fromName;
  const localPart = email?.split("@")[0]?.split(/[._+-]/)[0]?.trim();
  if (!localPart) return undefined;
  return localPart.charAt(0).toUpperCase() + localPart.slice(1);
}

/** Iniciais do avatar: primeira e última palavra do nome (uma letra só quando há uma palavra). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.charAt(0) ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.charAt(0) ?? "") : "";
  return (first + last).toLocaleUpperCase("pt-BR");
}

export interface ModuleProgress {
  number: number;
  title: string;
  completed: number;
  total: number;
  percent: number;
}

/** Aulas concluídas por módulo, na ordem do curso. */
export function moduleProgress(
  modules: readonly { number: number; title: string; lessons: readonly { code: string }[] }[],
  completedCodes: readonly string[],
): ModuleProgress[] {
  const done = new Set(completedCodes);
  return modules.map((module) => {
    const total = module.lessons.length;
    const completed = module.lessons.filter((lesson) => done.has(lesson.code)).length;
    return {
      number: module.number,
      title: module.title,
      completed,
      total,
      percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    };
  });
}

export interface ActivitySummary {
  /** Aulas concluídas nos últimos 7 dias. */
  lastWeek: number;
  /** Conclusão mais recente (ISO 8601) ou null. */
  lastCompletedAt: string | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Resumo da atividade a partir das datas de conclusão das aulas. Datas inválidas são ignoradas. */
export function summarizeActivity(completedAt: readonly string[], nowMs: number): ActivitySummary {
  const times = completedAt.map((iso) => Date.parse(iso)).filter((ms) => Number.isFinite(ms));
  if (times.length === 0) return { lastWeek: 0, lastCompletedAt: null };
  const latest = Math.max(...times);
  return {
    lastWeek: times.filter((ms) => ms <= nowMs && nowMs - ms < WEEK_MS).length,
    lastCompletedAt: new Date(latest).toISOString(),
  };
}

export interface CertificateJourneyInput {
  completedLessons: number;
  totalLessons: number;
  passedAssessments: number;
  totalAssessments: number;
  issued: boolean;
}

/** Quanto do caminho até o certificado já foi feito: cada aula e cada avaliação aprovada contam um passo. */
export function certificateJourneyPercent(input: CertificateJourneyInput): number {
  if (input.issued) return 100;
  const total = input.totalLessons + input.totalAssessments;
  if (total === 0) return 0;
  const done = Math.min(input.completedLessons, input.totalLessons) + Math.min(input.passedAssessments, input.totalAssessments);
  /* Sem certificado emitido, nunca mostra 100%: falta pelo menos a emissão (ou o nome no cadastro). */
  return Math.min(99, Math.round((done / total) * 100));
}
