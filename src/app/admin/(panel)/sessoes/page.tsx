import { requireAdmin } from "@/lib/admin/auth";
import { getAdminSessionsSnapshot } from "@/lib/admin/sessions";
import { SessionsClient } from "./SessionsClient";

export default async function AdminSessionsPage() {
  const session = await requireAdmin("/admin/sessoes");
  const snapshot = await getAdminSessionsSnapshot(session.userId);

  return <SessionsClient snapshot={snapshot} />;
}
