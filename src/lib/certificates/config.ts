import "server-only";

import { getCourse } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/* Configuração oficial do certificado de cada curso, em `site_settings`. Valor ausente ou inválido nunca liga a
   emissão nem inventa carga horária. */

export interface CertificateConfig {
  enabled: boolean;
  workloadMinutes: number | null;
  /** Só entra na soma sugerida do painel. */
  readingMinutes: number;
  numberPrefix: string;
  instructorName: string;
  contentSummary: string;
}

const DEFAULT_READING_MINUTES = 72;
const DEFAULT_NUMBER_PREFIX = "SB-DA";
const DEFAULT_INSTRUCTOR = "Maria Salete Brocca Denoni";

export function certificateSettingsKey(courseSlug: string): string {
  return `certificado_${courseSlug.replace(/-/g, "_")}`;
}

function text(value: unknown, maxLength: number): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed && trimmed.length <= maxLength ? trimmed : null;
}

export function parseCertificateConfig(courseSlug: string, value: unknown): CertificateConfig {
  const raw = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const workload = raw.workload_minutes;
  const reading = raw.reading_minutes;
  const prefix = text(raw.number_prefix, 12);
  return {
    enabled: raw.enabled === true,
    workloadMinutes: typeof workload === "number" && Number.isInteger(workload) && workload > 0 ? workload : null,
    readingMinutes:
      typeof reading === "number" && Number.isFinite(reading) && reading >= 0
        ? Math.round(reading)
        : DEFAULT_READING_MINUTES,
    numberPrefix: prefix && /^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(prefix) ? prefix : DEFAULT_NUMBER_PREFIX,
    instructorName: text(raw.instructor_name, 120) ?? DEFAULT_INSTRUCTOR,
    contentSummary:
      text(raw.content_summary, 2000) ??
      (getCourse(courseSlug)?.modules.map((module) => module.title).join("; ") ?? ""),
  };
}

export async function getCertificateConfig(courseSlug: string): Promise<CertificateConfig> {
  const { data, error } = await createSupabaseAdminClient()
    .from("site_settings")
    .select("value")
    .eq("key", certificateSettingsKey(courseSlug))
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler a configuração do certificado (${error.code})`);
  return parseCertificateConfig(courseSlug, data?.value);
}
