import { redirect } from "next/navigation";
import { safeAdminNext } from "@/lib/admin/admin-paths";
import { isCurrentUserAdmin } from "@/lib/admin/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { AdminLoginClient } from "./LoginClient";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; encerrada?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeAdminNext(params.next);

  const supabaseReady = isSupabaseConfigured();
  if (supabaseReady && (await isCurrentUserAdmin())) {
    redirect(nextPath);
  }

  return <AdminLoginClient nextPath={nextPath} demoMode={!supabaseReady} sessionEnded={params.encerrada === "1"} />;
}
