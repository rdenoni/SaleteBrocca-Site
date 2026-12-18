import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { parseAtendimentoSettings } from "./parse";

export const ATENDIMENTO_SETTINGS_KEY = "atendimento";

/* Sem banco ou com erro, a página abre sem agenda e sem lista de profissionais (WhatsApp no lugar da agenda). */
export async function getAtendimentoSettings(): Promise<ReturnType<typeof parseAtendimentoSettings>> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return parseAtendimentoSettings(null);
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("site_settings")
      .select("value")
      .eq("key", ATENDIMENTO_SETTINGS_KEY)
      .maybeSingle();
    return parseAtendimentoSettings(error ? null : data?.value);
  } catch {
    return parseAtendimentoSettings(null);
  }
}
