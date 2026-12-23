import { requireAdmin } from "@/lib/admin/auth";
import { getAdminCalcomSnapshot } from "@/lib/calcom/sync";
import { AgendamentosClient } from "./AgendamentosClient";

export default async function AdminAgendamentosPage() {
  await requireAdmin("/admin/agendamentos");
  const snapshot = await getAdminCalcomSnapshot({ autoSync: true });
  return <AgendamentosClient snapshot={snapshot} />;
}
