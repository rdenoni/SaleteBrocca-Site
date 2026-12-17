/** Carga horária legível: 333 -> "5h33min", 342 -> "5h42min", 300 -> "5h", 45 -> "45min", 305 -> "5h05min". */
export function formatWorkload(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}min`;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}min`;
}

export type WorkloadParts = {
  /** Soma de lesson_videos.duration_seconds das aulas do curso. */
  videoSeconds: number;
  /** Tempo estimado de leitura do material de apoio (configuração do certificado). */
  readingMinutes: number;
  /** estimated_minutes de cada avaliação obrigatória e publicada (nulos contam 0). */
  assessmentMinutes: ReadonlyArray<number | null>;
};

/**
 * Soma sugerida no painel (vídeo + leitura + avaliações). Não vai direto para o certificado: a carga horária oficial
 * é a que a responsável confirma na configuração (workload_minutes).
 */
export function suggestWorkloadMinutes({ videoSeconds, readingMinutes, assessmentMinutes }: WorkloadParts): number {
  const assessments = assessmentMinutes.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  return Math.round(videoSeconds / 60) + readingMinutes + assessments;
}
