import { requireAdmin } from "@/lib/admin/auth";
import { professionalsToText } from "@/lib/atendimento/parse";
import { getAtendimentoSettings } from "@/lib/atendimento/settings";
import { getAdminCalcomSnapshot } from "@/lib/calcom/sync";
import { AtendimentoClient } from "./AtendimentoClient";

export default async function AdminAtendimentoPage() {
  await requireAdmin("/admin/atendimento");
  const [{ agendaUrl, professionals }, calSnapshot] = await Promise.all([
    getAtendimentoSettings(),
    getAdminCalcomSnapshot({ autoSync: true }),
  ]);
  return (
    <AtendimentoClient
      agendaUrl={agendaUrl ?? ""}
      professionals={professionalsToText(professionals)}
      bookings={calSnapshot.bookings}
      apiConfigured={calSnapshot.apiConfigured}
    />
  );
}
