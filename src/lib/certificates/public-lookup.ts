import "server-only";

import { hashVerificationToken, isVerificationTokenFormat } from "@/lib/certificates/token";
import { checkRateLimit, isIpBlocked } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

const LOOKUP_LIMIT = 30;
const LOOKUP_WINDOW_MS = 10 * 60 * 1000;

/* Só o que a página pública pode mostrar: nada de e-mail, usuário, nota, motivo, PDF ou hash. */
const PUBLIC_COLUMNS =
  "certificate_number, status, issued_at, revoked_at, workload_minutes, student_name_snapshot, course_title_snapshot, instructor_name_snapshot";

export type PublicCertificate = Pick<
  Database["public"]["Tables"]["certificates"]["Row"],
  | "certificate_number"
  | "status"
  | "issued_at"
  | "revoked_at"
  | "workload_minutes"
  | "student_name_snapshot"
  | "course_title_snapshot"
  | "instructor_name_snapshot"
>;

export type CertificateLookup =
  | { state: "valid" | "revoked"; certificate: PublicCertificate }
  | { state: "not_found" | "rate_limited"; certificate?: undefined };

export async function lookupCertificateByToken(token: string, clientIp: string): Promise<CertificateLookup> {
  /* O limite (em memória) vem antes da lista de bloqueio (banco): uma enxurrada não vira consultas. */
  const limit = checkRateLimit(`validar-certificado:${clientIp}`, LOOKUP_LIMIT, LOOKUP_WINDOW_MS);
  if (!limit.allowed || (await isIpBlocked(clientIp))) return { state: "rate_limited" };
  if (!isVerificationTokenFormat(token)) return { state: "not_found" };

  /* Falha do banco vira "não encontrado" para o visitante; o registro no servidor nunca leva token nem hash. */
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("certificates")
      .select(PUBLIC_COLUMNS)
      .eq("verification_token_hash", hashVerificationToken(token))
      .maybeSingle();
    if (error) console.error("[validar-certificado] falha na consulta:", error.code, error.message);
    if (!data) return { state: "not_found" };
    return { state: data.status === "issued" ? "valid" : "revoked", certificate: data };
  } catch (err) {
    console.error("[validar-certificado] falha na consulta:", err instanceof Error ? err.message : "erro desconhecido");
    return { state: "not_found" };
  }
}
