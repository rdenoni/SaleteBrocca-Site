import type { CalcomPriority, CalcomSource, CalcomTriageStatus, Json } from "@/types/database";

export interface CalEventTypeSummary {
  id: number;
  title: string;
  slug: string;
  lengthInMinutes: number;
  hidden: boolean;
  description: string;
  bookingUrl: string;
}

export interface NormalizedCalBooking {
  bookingUid: string;
  calBookingId: number | null;
  eventTypeId: number | null;
  eventTypeSlug: string;
  eventTitle: string;
  calStatus: string;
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
  cancellationReason: string;
  rescheduledFromUid: string | null;
  responses: Record<string, string>;
  rawPayload: Json;
  source: CalcomSource;
}

export const TRIAGE_STATUS_LABELS: Record<CalcomTriageStatus, string> = {
  nova: "Nova demanda",
  em_triagem: "Em triagem",
  confirmada: "Confirmada",
  atendida: "Atendida",
  cancelada: "Cancelada",
  no_show: "Não compareceu",
};

export const PRIORITY_LABELS: Record<CalcomPriority, string> = {
  normal: "Normal",
  alta: "Alta",
  urgente: "Urgente",
};

export const CAL_STATUS_LABELS: Record<string, string> = {
  accepted: "Confirmado",
  upcoming: "Agendado",
  past: "Realizado",
  pending: "Aguardando aprovação",
  unconfirmed: "Não confirmado",
  awaiting_host: "Aguardando aprovação",
  cancelled: "Cancelado",
  rejected: "Recusado",
};

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function asString(val: unknown, maxLen = 500): string {
  if (typeof val === "string") return val.trim().slice(0, maxLen);
  if (typeof val === "number" && Number.isFinite(val)) return String(val);
  return "";
}

function asNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function normalizeCalStatus(rawStatus: unknown, triggerEvent?: string): string {
  const event = (triggerEvent ?? "").trim().toUpperCase();
  if (event === "BOOKING_CANCELLED") return "cancelled";
  if (event === "BOOKING_REJECTED") return "rejected";
  if (event === "BOOKING_REQUESTED") return "pending";

  const status = asString(rawStatus, 40).toLowerCase();
  if (status === "cancelled" || status === "canceled") return "cancelled";
  if (status === "rejected" || status === "declined") return "rejected";
  if (status === "pending" || status === "unconfirmed" || status === "awaiting_host") return "pending";
  if (status === "accepted" || status === "upcoming" || status === "confirmed" || status === "past") return "accepted";
  return status || "accepted";
}

function extractFieldValue(entry: unknown): string {
  if (typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean") {
    return String(entry).trim();
  }
  if (Array.isArray(entry)) {
    return entry.map((v) => extractFieldValue(v)).filter(Boolean).join(", ");
  }
  const obj = asRecord(entry);
  if ("value" in obj) return extractFieldValue(obj.value);
  if ("label" in obj && typeof obj.label === "string") return obj.label.trim();
  return "";
}

export function extractResponsesMap(raw: Record<string, unknown>): Record<string, string> {
  const candidates = [
    asRecord(raw.bookingFieldsResponses),
    asRecord(raw.responses),
    asRecord(raw.userFieldsResponses),
    asRecord(raw.customInputs),
  ];

  const out: Record<string, string> = {};
  for (const source of candidates) {
    for (const [key, rawEntry] of Object.entries(source)) {
      const obj = asRecord(rawEntry);
      const label = typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : key;
      const val = extractFieldValue(rawEntry);
      if (val && !(label in out)) {
        out[label.slice(0, 120)] = val.slice(0, 1000);
      }
    }
  }
  return out;
}

function extractAttendeePhone(attendee: Record<string, unknown>, raw: Record<string, unknown>): string {
  const direct = asString(attendee.phoneNumber ?? attendee.phone ?? attendee.whatsapp, 40);
  if (direct) return direct;

  const sources = [
    asRecord(raw.bookingFieldsResponses),
    asRecord(raw.responses),
    asRecord(raw.userFieldsResponses),
    asRecord(raw.customInputs),
  ];

  const phoneKeys = ["attendeePhoneNumber", "phoneNumber", "phone", "whatsapp", "telefone", "celular", "fone"];
  for (const src of sources) {
    for (const [key, value] of Object.entries(src)) {
      const lower = key.toLowerCase();
      if (phoneKeys.some((pk) => lower.includes(pk.toLowerCase()))) {
        const extracted = extractFieldValue(value);
        if (extracted && /\d{6,}/.test(extracted.replace(/\D/g, ""))) {
          return extracted.slice(0, 40);
        }
      }
    }
  }
  return "";
}

function safeIso(raw: unknown, fallbackIso: string): string {
  const str = asString(raw, 64);
  if (!str) return fallbackIso;
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? fallbackIso : parsed.toISOString();
}

function computeDurationMinutes(startIso: string, endIso: string, explicit: unknown): number {
  const num = asNumber(explicit);
  if (num !== null && num > 0) return Math.round(num);
  const diff = Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
  return diff > 0 ? diff : 30;
}

export function normalizeCalApiBooking(item: unknown): NormalizedCalBooking | null {
  const raw = asRecord(item);
  const uid = asString(raw.uid ?? raw.bookingUid, 140);
  if (!uid) return null;

  const nowIso = new Date().toISOString();
  const startTime = safeIso(raw.start ?? raw.startTime, nowIso);
  const endTime = safeIso(raw.end ?? raw.endTime, startTime);
  const durationMinutes = computeDurationMinutes(startTime, endTime, raw.duration);

  const attendees = Array.isArray(raw.attendees) ? raw.attendees : [];
  const firstAttendee = asRecord(attendees[0]);
  const organizer = asRecord(raw.organizer ?? (Array.isArray(raw.hosts) ? raw.hosts[0] : {}));
  const eventType = asRecord(raw.eventType);
  const responses = extractResponsesMap(raw);

  const meetingUrl = asString(
    raw.meetingUrl ?? asRecord(raw.videoCallData).url ?? (asString(raw.location).startsWith("http") ? raw.location : ""),
    500,
  );

  return {
    bookingUid: uid,
    calBookingId: asNumber(raw.id ?? raw.bookingId),
    eventTypeId: asNumber(raw.eventTypeId ?? eventType.id),
    eventTypeSlug: asString(eventType.slug ?? raw.type, 160),
    eventTitle: asString(raw.title ?? eventType.title ?? raw.type ?? "Agendamento Cal.com", 240),
    calStatus: normalizeCalStatus(raw.status),
    startTime,
    endTime,
    durationMinutes,
    attendeeName: asString(firstAttendee.name ?? responses.name ?? responses.Nome ?? "Participante", 160),
    attendeeEmail: asString(firstAttendee.email ?? responses.email ?? "", 180).toLowerCase(),
    attendeePhone: extractAttendeePhone(firstAttendee, raw),
    attendeeTimezone: asString(firstAttendee.timeZone ?? "America/Sao_Paulo", 80) || "America/Sao_Paulo",
    organizerName: asString(organizer.name, 160),
    organizerEmail: asString(organizer.email, 180).toLowerCase(),
    location: asString(raw.location, 300),
    meetingUrl,
    cancellationReason: asString(raw.cancellationReason ?? raw.reason, 500),
    rescheduledFromUid: asString(raw.rescheduledFromUid ?? raw.fromReschedule, 140) || null,
    responses,
    rawPayload: raw as Json,
    source: "calcom_api",
  };
}

export function normalizeCalWebhookPayload(body: unknown): {
  triggerEvent: string;
  booking: NormalizedCalBooking | null;
} {
  const root = asRecord(body);
  const triggerEvent = asString(root.triggerEvent, 80).toUpperCase() || "UNKNOWN";
  const payload = asRecord(root.payload);
  const uid = asString(payload.uid ?? payload.bookingUid, 140);
  if (!uid) return { triggerEvent, booking: null };

  const nowIso = new Date().toISOString();
  const startTime = safeIso(payload.startTime ?? payload.start, nowIso);
  const endTime = safeIso(payload.endTime ?? payload.end, startTime);
  const durationMinutes = computeDurationMinutes(startTime, endTime, payload.length ?? payload.duration);

  const attendees = Array.isArray(payload.attendees) ? payload.attendees : [];
  const firstAttendee = asRecord(attendees[0]);
  const organizer = asRecord(payload.organizer);
  const metadata = asRecord(payload.metadata);
  const videoCallData = asRecord(payload.videoCallData);
  const responses = extractResponsesMap(payload);

  const meetingUrl = asString(
    videoCallData.url ?? payload.meetingUrl ?? metadata.videoCallUrl ?? (asString(payload.location).startsWith("http") ? payload.location : ""),
    500,
  );

  return {
    triggerEvent,
    booking: {
      bookingUid: uid,
      calBookingId: asNumber(payload.bookingId ?? payload.id),
      eventTypeId: asNumber(payload.eventTypeId),
      eventTypeSlug: asString(payload.type ?? payload.slug, 160),
      eventTitle: asString(payload.title ?? payload.eventTitle ?? payload.type ?? "Agendamento Cal.com", 240),
      calStatus: normalizeCalStatus(payload.status, triggerEvent),
      startTime,
      endTime,
      durationMinutes,
      attendeeName: asString(firstAttendee.name ?? responses.name ?? responses.Nome ?? "Participante", 160),
      attendeeEmail: asString(firstAttendee.email ?? responses.email ?? "", 180).toLowerCase(),
      attendeePhone: extractAttendeePhone(firstAttendee, payload),
      attendeeTimezone: asString(firstAttendee.timeZone ?? "America/Sao_Paulo", 80) || "America/Sao_Paulo",
      organizerName: asString(organizer.name, 160),
      organizerEmail: asString(organizer.email, 180).toLowerCase(),
      location: asString(payload.location, 300),
      meetingUrl,
      cancellationReason: asString(payload.cancellationReason ?? payload.reason, 500),
      rescheduledFromUid: asString(payload.rescheduledFromUid ?? payload.rescheduledUid, 140) || null,
      responses,
      rawPayload: root as Json,
      source: "calcom_webhook",
    },
  };
}

/** Converte datetime-local (America/Sao_Paulo, UTC-3) para ISO UTC. */
export function parseBrasiliaDateTimeToUtcIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasExplicitTz = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed);
  const candidate = hasExplicitTz ? trimmed : `${trimmed.length === 16 ? `${trimmed}:00` : trimmed}-03:00`;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function normalizePhoneForWhatsApp(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return null;
  const withCountry = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}`;
}
