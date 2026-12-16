"use server";

import { revalidatePath } from "next/cache";
import { getStudentSession, isDemoMode } from "@/lib/content/student";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DELETION_SUBJECT, DELETION_SUCCESS, deletionRequestBody } from "./meus-dados";

export interface DeletionRequestState {
  status: "idle" | "ok" | "error";
  message: string;
}

const SUPPORT_PATH = "/area-do-aluno/suporte";

/* Só registra o pedido como chamado de suporte (categoria LGPD). Nada é apagado aqui: a exclusão é feita pelo
   administrador em Usuários. O chamado é gravado com o login do aluno (RLS), sem cliente admin. */
export async function requestAccountDeletionAction(): Promise<DeletionRequestState> {
  const session = isDemoMode() ? null : await getStudentSession();
  if (!session?.email) {
    return { status: "error", message: "Entre na sua conta para pedir a exclusão. Nada foi enviado." };
  }

  const limit = checkRateLimit(`deletion-request:${session.userId}`, 3, 10 * 60 * 1000);
  if (!limit.allowed) {
    return { status: "error", message: "Você acabou de tentar. Aguarde alguns minutos e tente de novo. Nada foi enviado." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: lookupError } = await supabase
    .from("support_tickets")
    .select("ticket_number")
    .eq("user_id", session.userId)
    .eq("subject", DELETION_SUBJECT)
    .neq("status", "closed")
    .limit(1);
  if (lookupError) {
    return { status: "error", message: "Não foi possível enviar o pedido agora. Tente novamente em instantes." };
  }
  if (existing.length > 0) {
    return {
      status: "ok",
      message: `Você já tem um pedido de exclusão em andamento (chamado #${existing[0].ticket_number}). A Encarregada responde em até 15 dias pelo seu e-mail.`,
    };
  }

  const { data: ticket, error: ticketError } = await supabase
    .from("support_tickets")
    .insert({
      user_id: session.userId,
      requester_name: session.name ?? "",
      requester_email: session.email,
      subject: DELETION_SUBJECT,
      category: "lgpd",
      status: "open",
    })
    .select("id, ticket_number")
    .single();
  if (ticketError || !ticket) {
    return { status: "error", message: "Não foi possível enviar o pedido agora. Tente novamente em instantes." };
  }

  const { error: messageError } = await supabase.from("support_messages").insert({
    ticket_id: ticket.id,
    sender_type: "user",
    sender_id: session.userId,
    sender_email: session.email,
    body: deletionRequestBody(session.email, new Date()),
  });
  if (messageError) {
    return {
      status: "error",
      message: `O pedido foi registrado (chamado #${ticket.ticket_number}), mas os detalhes não foram gravados. Escreva para contato@saletebrocca.com para confirmar.`,
    };
  }

  revalidatePath(SUPPORT_PATH);
  revalidatePath("/admin/suporte");
  return { status: "ok", message: DELETION_SUCCESS };
}
