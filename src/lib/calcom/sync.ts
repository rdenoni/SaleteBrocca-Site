import "server-only";
import { getRuntimeSecret, getRuntimeSecrets } from "@/lib/admin/secrets";
import { type Professional } from "@/lib/atendimento/parse";
import { getAtendimentoSettings } from "@/lib/atendimento/settings";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { CalcomPriority, CalcomSource, CalcomTriageStatus, Json } from "@/types/database";
import { fetchCalBookingsFromApi, fetchCalEventTypesFromApi } from "./client";
import type { CalEventTypeSummary, NormalizedCalBooking } from "./normalize";

export interface AdminCalcomBookingRow {
  id: string;
  bookingUid: string;
  calBookingId: number | null;
  eventTypeId: number | null;
  eventTypeSlug: string;
  eventTitle: string;
  calStatus: string;
  triageStatus: CalcomTriageStatus;
  priority: CalcomPriority;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  attendeeTimezone: string;
  organizerName: string;
  organizerEmail: string;
  location: string;
  meetingUrl: string;
  assignedTo: string;
  internalNotes: string;
  cancellationReason: string;
  rescheduledFromUid: string | null;
  responses: Record<string, string>;
  leadId: string | null;
  source: CalcomSource;
  lastSyncedAt: string;
  createdAt: string;
}

export interface AdminCalcomWebhookEventRow {
  id: number;
  bookingUid: string;
  triggerEvent: string;
  receivedAt: string;
  processedAt: string | null;
  error: string | null;
}

export interface AdminCalcomSnapshot {
  mode: "live" | "demo";
  apiConfigured: boolean;
  webhookConfigured: boolean;
  publicAgendaUrl: string | null;
  professionals: readonly Professional[];
  bookings: readonly AdminCalcomBookingRow[];
  eventTypes: readonly CalEventTypeSummary[];
  webhookEvents: readonly AdminCalcomWebhookEventRow[];
  syncError: string | null;
  counts: {
    total: number;
    upcoming: number;
    pendingTriage: number;
    completed: number;
    cancelled: number;
  };
}

function hasServerDb(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function toResponsesRecord(val: unknown): Record<string, string> {
  if (!val || typeof val !== "object" || Array.isArray(val)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim()) out[k] = v;
  }
  return out;
}

function mapDbRow(row: Record<string, unknown>): AdminCalcomBookingRow {
  return {
    id: String(row.id),
    bookingUid: String(row.booking_uid),
    calBookingId: typeof row.cal_booking_id === "number" ? row.cal_booking_id : null,
    eventTypeId: typeof row.event_type_id === "number" ? row.event_type_id : null,
    eventTypeSlug: String(row.event_type_slug ?? ""),
    eventTitle: String(row.event_title ?? ""),
    calStatus: String(row.cal_status ?? "accepted"),
    triageStatus: (row.triage_status as CalcomTriageStatus) ?? "nova",
    priority: (row.priority as CalcomPriority) ?? "normal",
    startTime: String(row.start_time),
    endTime: String(row.end_time),
    durationMinutes: typeof row.duration_minutes === "number" ? row.duration_minutes : 30,
    attendeeName: String(row.attendee_name ?? ""),
    attendeeEmail: String(row.attendee_email ?? ""),
    attendeePhone: String(row.attendee_phone ?? ""),
    attendeeTimezone: String(row.attendee_timezone ?? "America/Sao_Paulo"),
    organizerName: String(row.organizer_name ?? ""),
    organizerEmail: String(row.organizer_email ?? ""),
    location: String(row.location ?? ""),
    meetingUrl: String(row.meeting_url ?? ""),
    assignedTo: String(row.assigned_to ?? ""),
    internalNotes: String(row.internal_notes ?? ""),
    cancellationReason: String(row.cancellation_reason ?? ""),
    rescheduledFromUid: typeof row.rescheduled_from_uid === "string" ? row.rescheduled_from_uid : null,
    responses: toResponsesRecord(row.responses),
    leadId: typeof row.lead_id === "string" ? row.lead_id : null,
    source: (row.source as CalcomSource) ?? "calcom_api",
    lastSyncedAt: String(row.last_synced_at ?? row.created_at),
    createdAt: String(row.created_at),
  };
}

function formatDateTimePtBr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

async function createOrLinkLeadForNormalizedBooking(
  booking: NormalizedCalBooking,
  existingLeadId: string | null,
): Promise<string | null> {
  if (existingLeadId) return existingLeadId;
  if (!booking.attendeeName && !booking.attendeeEmail && !booking.attendeePhone) return null;

  const admin = createSupabaseAdminClient();
  if (booking.attendeeEmail) {
    const { data: found } = await admin
      .from("leads")
      .select("id")
      .ilike("email", booking.attendeeEmail)
      .limit(1)
      .maybeSingle();
    if (found?.id) return found.id;
  }

  const tags = ["cal.com", booking.eventTypeSlug || "agendamento"].filter(Boolean).slice(0, 8);
  const notes = [
    `Agendamento Cal.com: ${booking.eventTitle}`,
    `Horário: ${formatDateTimePtBr(booking.startTime)}`,
    `UID: ${booking.bookingUid}`,
  ].join("\n");

  const { data: created } = await admin
    .from("leads")
    .insert({
      name: booking.attendeeName || booking.attendeeEmail || "Agendamento Cal.com",
      email: booking.attendeeEmail,
      whatsapp: booking.attendeePhone,
      source: "avaliacao",
      status: "new",
      tags,
      notes,
    })
    .select("id")
    .single();

  return created?.id ?? null;
}

async function notifyAdminInboxForCalWebhook(booking: NormalizedCalBooking, triggerEvent: string): Promise<void> {
  const importantEvents = new Set([
    "BOOKING_CREATED",
    "BOOKING_REQUESTED",
    "BOOKING_RESCHEDULED",
    "BOOKING_CANCELLED",
  ]);
  if (!importantEvents.has(triggerEvent)) return;

  try {
    const runtime = await getRuntimeSecrets(["ADMIN_FROM_EMAIL", "RESEND_API_KEY"]);
    const toEmail = runtime.ADMIN_FROM_EMAIL || "contato@saletebrocca.com";
    const fromEmail = booking.attendeeEmail || `${booking.attendeeName || "Cal.com"}`;

    const actionLabel =
      triggerEvent === "BOOKING_CANCELLED"
        ? "Agendamento cancelado"
        : triggerEvent === "BOOKING_RESCHEDULED"
          ? "Agendamento remarcado"
          : triggerEvent === "BOOKING_REQUESTED"
            ? "Solicitação de agendamento"
            : "Novo agendamento";

    const subject = `[Cal.com] ${actionLabel} — ${booking.attendeeName || booking.eventTitle}`;
    const bodyLines = [
      `${actionLabel} registrado no Cal.com.`,
      "",
      `Tipo: ${booking.eventTitle}`,
      `Data/Hora (Brasília): ${formatDateTimePtBr(booking.startTime)}`,
      `Paciente / Solicitante: ${booking.attendeeName || "—"}`,
      booking.attendeeEmail ? `E-mail: ${booking.attendeeEmail}` : null,
      booking.attendeePhone ? `Telefone / WhatsApp: ${booking.attendeePhone}` : null,
      booking.meetingUrl ? `Sala de vídeo: ${booking.meetingUrl}` : null,
      booking.cancellationReason ? `Motivo: ${booking.cancellationReason}` : null,
      `UID: ${booking.bookingUid}`,
    ].filter((line): line is string => line !== null);
    const bodyText = bodyLines.join("\n").slice(0, 20000);

    const admin = createSupabaseAdminClient();
    await admin.from("admin_emails").insert({
      thread_id: `calcom:${booking.bookingUid}`.slice(0, 180),
      direction: "inbound",
      from_email: fromEmail.slice(0, 200),
      to_email: toEmail,
      subject: subject.slice(0, 200),
      body_text: bodyText,
      status: "unread",
      external_id: `${booking.bookingUid}:${triggerEvent}`,
    });

    if (runtime.RESEND_API_KEY) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${runtime.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `Agenda Salete Brocca <${toEmail}>`,
          to: [toEmail],
          reply_to: booking.attendeeEmail || undefined,
          subject: subject.slice(0, 200),
          text: bodyText,
        }),
      }).catch(() => null);
    }
  } catch {
    /* Falha no espelho de e-mail não interrompe o webhook do Cal.com. */
  }
}

export async function upsertCalBookingFromNormalized(
  booking: NormalizedCalBooking,
  options: { triggerEvent?: string; notifyInbox?: boolean; syncLead?: boolean } = {},
): Promise<{ ok: boolean; error?: string; id?: string }> {
  if (!hasServerDb()) return { ok: false, error: "Supabase não configurado." };

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("calcom_bookings")
    .select("id, triage_status, priority, assigned_to, internal_notes, lead_id")
    .eq("booking_uid", booking.bookingUid)
    .maybeSingle();

  const isCalCancelled = booking.calStatus === "cancelled" || booking.calStatus === "rejected";
  let nextTriage: CalcomTriageStatus = existing?.triage_status ?? "nova";
  if (isCalCancelled) {
    nextTriage = "cancelada";
  } else if (existing?.triage_status === "cancelada" && booking.calStatus === "accepted") {
    nextTriage = "confirmada";
  }

  let leadId = existing?.lead_id ?? null;
  if (options.syncLead && !leadId && !isCalCancelled) {
    leadId = await createOrLinkLeadForNormalizedBooking(booking, null);
  }

  const nowIso = new Date().toISOString();
  const { data: upserted, error } = await admin
    .from("calcom_bookings")
    .upsert(
      {
        booking_uid: booking.bookingUid,
        cal_booking_id: booking.calBookingId,
        event_type_id: booking.eventTypeId,
        event_type_slug: booking.eventTypeSlug,
        event_title: booking.eventTitle,
        cal_status: booking.calStatus,
        triage_status: nextTriage,
        priority: existing?.priority ?? "normal",
        start_time: booking.startTime,
        end_time: booking.endTime,
        duration_minutes: booking.durationMinutes,
        attendee_name: booking.attendeeName,
        attendee_email: booking.attendeeEmail,
        attendee_phone: booking.attendeePhone,
        attendee_timezone: booking.attendeeTimezone,
        organizer_name: booking.organizerName,
        organizer_email: booking.organizerEmail,
        location: booking.location,
        meeting_url: booking.meetingUrl,
        assigned_to: existing?.assigned_to ?? "",
        internal_notes: existing?.internal_notes ?? "",
        cancellation_reason: booking.cancellationReason,
        rescheduled_from_uid: booking.rescheduledFromUid,
        responses: booking.responses as Json,
        raw_payload: booking.rawPayload,
        lead_id: leadId,
        source: booking.source,
        last_synced_at: nowIso,
      },
      { onConflict: "booking_uid" },
    )
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  if (options.notifyInbox && options.triggerEvent) {
    await notifyAdminInboxForCalWebhook(booking, options.triggerEvent);
  }

  return { ok: true, id: upserted?.id };
}

export async function syncCalBookingsFromApi(): Promise<{
  ok: boolean;
  syncedCount: number;
  error: string | null;
}> {
  if (!hasServerDb()) {
    return { ok: false, syncedCount: 0, error: "Supabase não configurado." };
  }

  const apiKey = await getRuntimeSecret("CALCOM_API_KEY");
  if (!apiKey) {
    return { ok: false, syncedCount: 0, error: "CALCOM_API_KEY não configurada." };
  }

  const res = await fetchCalBookingsFromApi(apiKey, { take: 100 });
  if (!res.ok || !res.data) {
    return { ok: false, syncedCount: 0, error: res.error ?? "Erro ao consultar API do Cal.com." };
  }

  let syncedCount = 0;
  for (const item of res.data) {
    const result = await upsertCalBookingFromNormalized(item, { syncLead: false, notifyInbox: false });
    if (result.ok) syncedCount++;
  }

  return { ok: true, syncedCount, error: null };
}

export async function linkBookingToCrmLead(bookingId: string): Promise<{
  ok: boolean;
  leadId?: string;
  alreadyLinked?: boolean;
  error?: string;
}> {
  if (!hasServerDb()) return { ok: false, error: "Supabase não configurado." };
  const admin = createSupabaseAdminClient();
  const { data: row, error } = await admin.from("calcom_bookings").select("*").eq("id", bookingId).maybeSingle();
  if (error || !row) return { ok: false, error: "Demanda não encontrada." };
  if (row.lead_id) return { ok: true, leadId: row.lead_id, alreadyLinked: true };

  const normalized: NormalizedCalBooking = {
    bookingUid: row.booking_uid,
    calBookingId: row.cal_booking_id,
    eventTypeId: row.event_type_id,
    eventTypeSlug: row.event_type_slug,
    eventTitle: row.event_title,
    calStatus: row.cal_status,
    startTime: row.start_time,
    endTime: row.end_time,
    durationMinutes: row.duration_minutes,
    attendeeName: row.attendee_name,
    attendeeEmail: row.attendee_email,
    attendeePhone: row.attendee_phone,
    attendeeTimezone: row.attendee_timezone,
    organizerName: row.organizer_name,
    organizerEmail: row.organizer_email,
    location: row.location,
    meetingUrl: row.meeting_url,
    cancellationReason: row.cancellation_reason,
    rescheduledFromUid: row.rescheduled_from_uid,
    responses: toResponsesRecord(row.responses),
    rawPayload: row.raw_payload,
    source: row.source,
  };

  const leadId = await createOrLinkLeadForNormalizedBooking(normalized, null);
  if (!leadId) return { ok: false, error: "Informe nome ou contato para criar o lead no CRM." };

  await admin.from("calcom_bookings").update({ lead_id: leadId }).eq("id", bookingId);
  return { ok: true, leadId, alreadyLinked: false };
}

export async function getAdminCalcomSnapshot(options: { autoSync?: boolean } = {}): Promise<AdminCalcomSnapshot> {
  const [secrets, atendimento] = await Promise.all([
    getRuntimeSecrets(["CALCOM_API_KEY", "CALCOM_WEBHOOK_SECRET"]),
    getAtendimentoSettings(),
  ]);

  const apiKey = secrets.CALCOM_API_KEY ?? "";
  const webhookSecret = secrets.CALCOM_WEBHOOK_SECRET ?? "";
  const apiConfigured = Boolean(apiKey);
  const webhookConfigured = Boolean(webhookSecret);

  if (!hasServerDb()) {
    return {
      mode: "demo",
      apiConfigured,
      webhookConfigured,
      publicAgendaUrl: atendimento.agendaUrl,
      professionals: atendimento.professionals,
      bookings: [],
      eventTypes: [],
      webhookEvents: [],
      syncError: null,
      counts: { total: 0, upcoming: 0, pendingTriage: 0, completed: 0, cancelled: 0 },
    };
  }

  let syncError: string | null = null;
  let eventTypes: CalEventTypeSummary[] = [];

  if (apiConfigured) {
    const tasks: [
      Promise<{ ok: boolean; error: string | null }>,
      Promise<{ ok: boolean; data: CalEventTypeSummary[] | null; error: string | null }>,
    ] = [
      options.autoSync === false ? Promise.resolve({ ok: true, error: null }) : syncCalBookingsFromApi(),
      fetchCalEventTypesFromApi(apiKey),
    ];

    const [syncRes, eventTypesRes] = await Promise.all(tasks);
    if (!syncRes.ok && syncRes.error) {
      syncError = syncRes.error;
    }
    if (eventTypesRes.ok && eventTypesRes.data) {
      eventTypes = eventTypesRes.data;
    } else if (!syncError && eventTypesRes.error) {
      syncError = eventTypesRes.error;
    }
  }

  const admin = createSupabaseAdminClient();
  const [bookingsRes, webhooksRes] = await Promise.all([
    admin.from("calcom_bookings").select("*").order("start_time", { ascending: false }).limit(300),
    admin.from("calcom_webhook_events").select("id, booking_uid, trigger_event, received_at, processed_at, error").order("received_at", { ascending: false }).limit(50),
  ]);

  const bookings = (bookingsRes.data ?? []).map((row) => mapDbRow(row as unknown as Record<string, unknown>));
  const webhookEvents: AdminCalcomWebhookEventRow[] = (webhooksRes.data ?? []).map((row) => ({
    id: row.id,
    bookingUid: row.booking_uid,
    triggerEvent: row.trigger_event,
    receivedAt: row.received_at,
    processedAt: row.processed_at,
    error: row.error,
  }));

  const nowMs = Date.now();
  let upcoming = 0;
  let pendingTriage = 0;
  let completed = 0;
  let cancelled = 0;

  for (const b of bookings) {
    const isCancelled = b.triageStatus === "cancelada" || b.calStatus === "cancelled" || b.calStatus === "rejected";
    if (isCancelled || b.triageStatus === "no_show") {
      cancelled++;
    } else if (b.triageStatus === "atendida") {
      completed++;
    } else {
      const startMs = new Date(b.startTime).getTime();
      if (!Number.isNaN(startMs) && startMs >= nowMs) {
        upcoming++;
      }
      if (b.triageStatus === "nova" || b.triageStatus === "em_triagem" || b.calStatus === "pending") {
        pendingTriage++;
      }
    }
  }

  return {
    mode: "live",
    apiConfigured,
    webhookConfigured,
    publicAgendaUrl: atendimento.agendaUrl,
    professionals: atendimento.professionals,
    bookings,
    eventTypes,
    webhookEvents,
    syncError,
    counts: {
      total: bookings.length,
      upcoming,
      pendingTriage,
      completed,
      cancelled,
    },
  };
}
