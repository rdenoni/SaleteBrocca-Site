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
