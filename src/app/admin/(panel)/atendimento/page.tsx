import { requireAdmin } from "@/lib/admin/auth";
import { professionalsToText } from "@/lib/atendimento/parse";
import { getAtendimentoSettings } from "@/lib/atendimento/settings";
import { AtendimentoClient } from "./AtendimentoClient";

export default async function AdminAtendimentoPage() {
  await requireAdmin("/admin/atendimento");
  const { agendaUrl, professionals } = await getAtendimentoSettings();
  return <AtendimentoClient agendaUrl={agendaUrl ?? ""} professionals={professionalsToText(professionals)} />;
}
