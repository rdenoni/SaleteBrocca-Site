/* Regra única de acesso ao curso, sem dependência de servidor: usada pela Área do Aluno, pelo painel e pelos testes. */

export interface EnrollmentAccessFields {
  status: string;
  /** Fim do acesso (ISO) ou null quando a matrícula não vence. */
  expiresAt: string | null;
}

/** Matrícula que ainda libera o curso: ativa e dentro do prazo. */
export function enrollmentGrantsAccess(item: EnrollmentAccessFields, nowMs: number = Date.now()): boolean {
  return item.status === "active" && (!item.expiresAt || Date.parse(item.expiresAt) > nowMs);
}

/** O mesmo prazo em filtro do Supabase (`.or(...)`), para contar no banco só as matrículas que ainda liberam o curso. */
export function stillValidFilter(now: Date = new Date()): string {
  return `expires_at.is.null,expires_at.gt.${now.toISOString()}`;
}
