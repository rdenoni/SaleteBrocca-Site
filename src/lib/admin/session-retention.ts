/* Marco Civil da Internet, art. 15: registros de acesso a aplicações ficam guardados por, no mínimo, 6 meses. */
export const SESSION_RETENTION_MONTHS = 6;

/* Sessões com last_seen_at anterior a este instante (ISO) já podem ser apagadas: 6 meses corridos, nunca menos. */
export function sessionRetentionCutoff(now: number): string {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - SESSION_RETENTION_MONTHS);
  return cutoff.toISOString();
}

/* Verdadeiro se já passou `intervalMs` desde `lastRunAt` (0 = nunca rodou). */
export function isCleanupDue(lastRunAt: number, now: number, intervalMs: number): boolean {
  return now - lastRunAt >= intervalMs;
}
