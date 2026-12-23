"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { logAdminAction, requireAdmin } from "@/lib/admin/auth";
import { getRuntimeSecret } from "@/lib/admin/secrets";
import { parseAgendaUrl } from "@/lib/atendimento/parse";
import { ATENDIMENTO_SETTINGS_KEY, getAtendimentoSettings } from "@/lib/atendimento/settings";
import {
  cancelCalBookingRemote,
  confirmCalBookingRemote,
  declineCalBookingRemote,
  rescheduleCalBookingRemote,
} from "@/lib/calcom/client";
import { parseBrasiliaDateTimeToUtcIso } from "@/lib/calcom/normalize";
import { linkBookingToCrmLead, syncCalBookingsFromApi } from "@/lib/calcom/sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CalcomPriority, CalcomTriageStatus, Json } from "@/types/database";

const VALID_TRIAGE: readonly CalcomTriageStatus[] = [
  "nova",
  "em_triagem",
  "confirmada",
  "atendida",
  "cancelada",
  "no_show",
];
const VALID_PRIORITY: readonly CalcomPriority[] = ["normal", "alta", "urgente"];

export async function syncCalcomBookingsAction(
  _prev: AdminActionState,
  _formData: FormData,
): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/agendamentos");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase para sincronizar agendamentos." };
  }

  const res = await syncCalBookingsFromApi();
  if (!res.ok) {
    return { status: "error", message: res.error ?? "Não foi possível sincronizar com o Cal.com." };
  }

  await logAdminAction({
    session,
    action: "calcom.sync",
    targetType: "calcom_bookings",
    metadata: { syncedCount: res.syncedCount },
  });

  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
  return {
    status: "ok",
    message:
      res.syncedCount > 0
        ? `${res.syncedCount} agendamento(s) sincronizado(s) com o Cal.com.`
        : "Sincronização concluída: nenhum agendamento encontrado no Cal.com.",
  };
}

export async function createManualDemandAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/agendamentos");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase para salvar demandas." };
  }

  const attendeeName = String(formData.get("attendeeName") ?? "").trim().slice(0, 160);
  const attendeeEmail = String(formData.get("attendeeEmail") ?? "").trim().toLowerCase().slice(0, 180);
  const attendeePhone = String(formData.get("attendeePhone") ?? "").trim().slice(0, 40);
  const eventTitle = String(formData.get("eventTitle") ?? "").trim().slice(0, 240) || "Atendimento Clínico";
  const rawStart = String(formData.get("startTime") ?? "").trim();
  const durationRaw = Number(formData.get("durationMinutes") ?? 50);
  const durationMinutes = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.min(480, Math.round(durationRaw)) : 50;
  const rawPriority = String(formData.get("priority") ?? "normal").trim() as CalcomPriority;
  const priority: CalcomPriority = VALID_PRIORITY.includes(rawPriority) ? rawPriority : "normal";
  const assignedTo = String(formData.get("assignedTo") ?? "").trim().slice(0, 160);
  const internalNotes = String(formData.get("internalNotes") ?? "").trim().slice(0, 4000);

  if (!attendeeName) {
    return { status: "error", message: "Informe o nome do solicitante ou paciente." };
  }

  const startIso = parseBrasiliaDateTimeToUtcIso(rawStart) ?? new Date().toISOString();
  const endIso = new Date(new Date(startIso).getTime() + durationMinutes * 60_000).toISOString();
  const bookingUid = `manual-${randomUUID()}`;

  const admin = createSupabaseAdminClient();
  const { data: inserted, error } = await admin
    .from("calcom_bookings")
    .insert({
      booking_uid: bookingUid,
      event_title: eventTitle,
      event_type_slug: "manual",
      cal_status: "accepted",
      triage_status: "nova",
      priority,
      start_time: startIso,
      end_time: endIso,
      duration_minutes: durationMinutes,
      attendee_name: attendeeName,
      attendee_email: attendeeEmail,
      attendee_phone: attendeePhone,
      assigned_to: assignedTo,
      internal_notes: internalNotes,
      source: "manual",
    })
    .select("id")
    .single();

  if (error) return { status: "error", message: error.message };

  if (formData.get("alsoCreateLead") === "on" && inserted?.id) {
    await linkBookingToCrmLead(inserted.id);
    revalidatePath("/admin/crm");
  }

  await logAdminAction({
    session,
    action: "calcom.create_manual",
    targetType: "calcom_bookings",
    targetId: bookingUid,
    metadata: { attendeeName, eventTitle },
  });

  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
  return { status: "ok", message: `Demanda "${attendeeName}" registrada na agenda.` };
}

export async function updateDemandTriageAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/agendamentos");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase para atualizar demandas." };
  }

  const id = String(formData.get("id") ?? "").trim();
  const rawTriage = String(formData.get("triageStatus") ?? "nova").trim() as CalcomTriageStatus;
  const rawPriority = String(formData.get("priority") ?? "normal").trim() as CalcomPriority;
  const assignedTo = String(formData.get("assignedTo") ?? "").trim().slice(0, 160);
  const internalNotes = String(formData.get("internalNotes") ?? "").trim().slice(0, 4000);

  if (!id) return { status: "error", message: "Demanda não identificada." };

  const triageStatus: CalcomTriageStatus = VALID_TRIAGE.includes(rawTriage) ? rawTriage : "nova";
  const priority: CalcomPriority = VALID_PRIORITY.includes(rawPriority) ? rawPriority : "normal";

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("calcom_bookings")
    .update({
      triage_status: triageStatus,
      priority,
      assigned_to: assignedTo,
      internal_notes: internalNotes,
    })
    .eq("id", id);

  if (error) return { status: "error", message: error.message };

  await logAdminAction({
    session,
    action: "calcom.update_triage",
    targetType: "calcom_bookings",
    targetId: id,
    metadata: { triageStatus, priority, assignedTo },
  });

  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
  return { status: "ok", message: "Triagem e observações da demanda salvas." };
}

export async function calcomRemoteAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/agendamentos");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase e a API Key do Cal.com." };
  }

  const id = String(formData.get("id") ?? "").trim();
  const bookingUid = String(formData.get("bookingUid") ?? "").trim();
  const intent = String(formData.get("intent") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
  const newStartRaw = String(formData.get("newStart") ?? "").trim();

  if (!id || !bookingUid) {
    return { status: "error", message: "Agendamento inválido." };
  }

  const apiKey = await getRuntimeSecret("CALCOM_API_KEY");
  if (!apiKey) {
    return {
      status: "error",
      message: "Configure CALCOM_API_KEY em Variáveis & Chaves (/admin/integracoes) para agir diretamente no Cal.com.",
    };
  }

  const admin = createSupabaseAdminClient();

  if (intent === "confirm") {
    const res = await confirmCalBookingRemote(apiKey, bookingUid);
    if (!res.ok) return { status: "error", message: res.error ?? "Erro ao confirmar no Cal.com." };
    await admin.from("calcom_bookings").update({ cal_status: "accepted", triage_status: "confirmada" }).eq("id", id);
    await logAdminAction({ session, action: "calcom.remote_confirm", targetType: "calcom_bookings", targetId: bookingUid });
    await syncCalBookingsFromApi().catch(() => null);
    revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
    return { status: "ok", message: "Agendamento confirmado no Cal.com." };
  }

  if (intent === "decline") {
    const declineReason = reason || "Horário indisponível no momento.";
    const res = await declineCalBookingRemote(apiKey, bookingUid, declineReason);
    if (!res.ok) return { status: "error", message: res.error ?? "Erro ao recusar no Cal.com." };
    await admin
      .from("calcom_bookings")
      .update({ cal_status: "rejected", triage_status: "cancelada", cancellation_reason: declineReason })
      .eq("id", id);
    await logAdminAction({
      session,
      action: "calcom.remote_decline",
      targetType: "calcom_bookings",
      targetId: bookingUid,
      metadata: { reason: declineReason },
    });
    revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
    return { status: "ok", message: "Agendamento recusado no Cal.com." };
  }

  if (intent === "cancel") {
    const cancelReason = reason || "Cancelado pela administração.";
    const res = await cancelCalBookingRemote(apiKey, bookingUid, cancelReason);
    if (!res.ok) return { status: "error", message: res.error ?? "Erro ao cancelar no Cal.com." };
    await admin
      .from("calcom_bookings")
      .update({ cal_status: "cancelled", triage_status: "cancelada", cancellation_reason: cancelReason })
      .eq("id", id);
    await logAdminAction({
      session,
      action: "calcom.remote_cancel",
      targetType: "calcom_bookings",
      targetId: bookingUid,
      metadata: { reason: cancelReason },
    });
    revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
    return { status: "ok", message: "Agendamento cancelado no Cal.com." };
  }

  if (intent === "reschedule") {
    const startUtcIso = parseBrasiliaDateTimeToUtcIso(newStartRaw);
    if (!startUtcIso) {
      return { status: "error", message: "Informe uma nova data e horário válidos para remarcar." };
    }
    const res = await rescheduleCalBookingRemote(apiKey, bookingUid, startUtcIso, reason || undefined);
    if (!res.ok) return { status: "error", message: res.error ?? "Erro ao remarcar no Cal.com." };
    await logAdminAction({
      session,
      action: "calcom.remote_reschedule",
      targetType: "calcom_bookings",
      targetId: bookingUid,
      metadata: { startUtcIso, reason },
    });
    await syncCalBookingsFromApi().catch(() => null);
    revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
    return { status: "ok", message: "Agendamento remarcado no Cal.com e sincronizado." };
  }

  return { status: "error", message: "Ação desconhecida." };
}

export async function linkBookingCrmAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/agendamentos");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase para enviar ao CRM." };
  }

  const id = String(formData.get("id") ?? "").trim();
  if (!id) return { status: "error", message: "Demanda não identificada." };

  const res = await linkBookingToCrmLead(id);
  if (!res.ok) return { status: "error", message: res.error ?? "Não foi possível vincular ao CRM." };

  await logAdminAction({
    session,
    action: "calcom.link_crm",
    targetType: "calcom_bookings",
    targetId: id,
    metadata: { leadId: res.leadId },
  });

  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
  revalidatePath("/admin/crm");
  return {
    status: "ok",
    message: res.alreadyLinked ? "Demanda já está vinculada ao CRM." : "Lead criado e vinculado ao CRM.",
  };
}

export async function deleteDemandAction(formData: FormData): Promise<void> {
  const session = await requireAdmin("/admin/agendamentos");
  const id = String(formData.get("id") ?? "").trim();
  if (!id || session.mode !== "live") return;

  const admin = createSupabaseAdminClient();
  await admin.from("calcom_bookings").delete().eq("id", id);
  await logAdminAction({
    session,
    action: "calcom.delete_record",
    targetType: "calcom_bookings",
    targetId: id,
  });
  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
}

export async function publishEventTypeToAtendimentoAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const session = await requireAdmin("/admin/agendamentos");
  if (session.mode !== "live") {
    return { status: "error", message: "Modo demonstração: conecte o Supabase para publicar a agenda." };
  }

  const rawUrl = String(formData.get("bookingUrl") ?? "").trim();
  const parsedUrl = parseAgendaUrl(rawUrl);
  if (!parsedUrl) {
    return { status: "error", message: "URL de agenda do Cal.com inválida." };
  }

  const current = await getAtendimentoSettings();
  const { error } = await createSupabaseAdminClient()
    .from("site_settings")
    .upsert(
      {
        key: ATENDIMENTO_SETTINGS_KEY,
        value: { agendaUrl: parsedUrl, professionals: current.professionals } as unknown as Json,
        updated_by: session.userId,
      },
      { onConflict: "key" },
    );

  if (error) return { status: "error", message: error.message };

  await logAdminAction({
    session,
    action: "calcom.publish_atendimento_url",
    targetType: "site_settings",
    targetId: ATENDIMENTO_SETTINGS_KEY,
    metadata: { agendaUrl: parsedUrl },
  });

  revalidatePath("/atendimento");
  revalidatePath("/admin/atendimento");
  revalidatePath("/admin/agendamentos");
  revalidatePath("/admin/atendimento");
  return { status: "ok", message: `Agenda pública (/atendimento) atualizada para ${parsedUrl}.` };
}
