import { requireAdmin } from "@/lib/admin/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { MarketingClient, type ManualChecks } from "./MarketingClient";

export default async function AdminMarketingPage() {
  const session = await requireAdmin("/admin/marketing");

  const environment = process.env.CONTEXT || process.env.NODE_ENV || "development";

  let manualChecks: ManualChecks = {
    pixelCreated: false,
    autoEventsDisabled: false,
    advancedMatchingDisabled: false,
    capiTokenInKiwify: false,
    domainVerified: false,
  };

  if (session.mode === "live" && isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const admin = createSupabaseAdminClient();
    const { data } = await admin.from("site_settings").select("value").eq("key", "marketing_checklist").maybeSingle();
    const val = (data?.value ?? {}) as Record<string, unknown>;
    manualChecks = {
      pixelCreated: Boolean(val.pixelCreated),
      autoEventsDisabled: Boolean(val.autoEventsDisabled),
      advancedMatchingDisabled: Boolean(val.advancedMatchingDisabled),
      capiTokenInKiwify: Boolean(val.capiTokenInKiwify),
      domainVerified: Boolean(val.domainVerified),
    };
  }

  return <MarketingClient environment={environment} manualChecks={manualChecks} />;
}
