import "server-only";
import {
  normalizeCalApiBooking,
  type CalEventTypeSummary,
  type NormalizedCalBooking,
} from "./normalize";

const CALCOM_API_BASE = "https://api.cal.com/v2";
const CALCOM_BOOKINGS_VERSION = "2024-08-13";
const CALCOM_EVENT_TYPES_VERSION = "2024-06-14";

export interface CalApiResult<T> {
  ok: boolean;
  data: T | null;
  error: string | null;
  statusCode: number;
}

function extractApiError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const err = obj.error;
    if (err && typeof err === "object") {
      const msg = (err as Record<string, unknown>).message;
      if (typeof msg === "string" && msg.trim()) return msg.trim();
    }
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message.trim();
  }
  return fallback;
}

async function calFetch<T>(
  apiKey: string,
  path: string,
  options: {
    method?: "GET" | "POST";
    version?: string;
    body?: Record<string, unknown>;
    timeoutMs?: number;
  } = {},
): Promise<CalApiResult<T>> {
  const { method = "GET", version = CALCOM_BOOKINGS_VERSION, body, timeoutMs = 6000 } = options;
  try {
    const response = await fetch(`${CALCOM_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "cal-api-version": version,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });

    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok) {
      return {
        ok: false,
        data: null,
        error: extractApiError(json, `Erro HTTP ${response.status} na API do Cal.com.`),
        statusCode: response.status,
      };
    }

    return {
      ok: true,
      data: (json?.data ?? json) as T,
      error: null,
      statusCode: response.status,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Falha de rede ao consultar o Cal.com.";
    return { ok: false, data: null, error: message, statusCode: 0 };
  }
}

export async function fetchCalBookingsFromApi(
  apiKey: string,
  params: { take?: number; skip?: number; status?: string } = {},
): Promise<CalApiResult<NormalizedCalBooking[]>> {
  const query = new URLSearchParams();
  query.set("take", String(params.take ?? 100));
  query.set("skip", String(params.skip ?? 0));
  query.set("sortStart", "desc");
  if (params.status) query.set("status", params.status);

  const res = await calFetch<unknown[]>(apiKey, `/bookings?${query.toString()}`, {
    version: CALCOM_BOOKINGS_VERSION,
  });

  if (!res.ok) {
    return { ok: false, data: null, error: res.error, statusCode: res.statusCode };
  }

  const rawList = Array.isArray(res.data) ? res.data : [];
  const normalized = rawList
    .map((item) => normalizeCalApiBooking(item))
    .filter((item): item is NormalizedCalBooking => item !== null);

  return { ok: true, data: normalized, error: null, statusCode: res.statusCode };
}

function parseEventTypeEntry(raw: unknown): CalEventTypeSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "number" ? obj.id : Number(obj.id);
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  const slug = typeof obj.slug === "string" ? obj.slug.trim() : "";
  if (!Number.isFinite(id) || !title) return null;

  const lengthRaw = typeof obj.lengthInMinutes === "number" ? obj.lengthInMinutes : Number(obj.length ?? 30);
  const owner = (obj.owner ?? {}) as Record<string, unknown>;
  const username = typeof owner.username === "string" ? owner.username.trim() : "";
  const bookingUrl =
    typeof obj.bookingUrl === "string" && obj.bookingUrl.startsWith("https://")
      ? obj.bookingUrl
      : username && slug
        ? `https://cal.com/${username}/${slug}`
        : "";

  return {
    id,
    title,
    slug,
    lengthInMinutes: Number.isFinite(lengthRaw) && lengthRaw > 0 ? lengthRaw : 30,
    hidden: Boolean(obj.hidden),
    description: typeof obj.description === "string" ? obj.description.trim() : "",
    bookingUrl,
  };
}

export async function fetchCalEventTypesFromApi(apiKey: string): Promise<CalApiResult<CalEventTypeSummary[]>> {
  const res = await calFetch<unknown>(apiKey, "/event-types", {
    version: CALCOM_EVENT_TYPES_VERSION,
  });

  if (!res.ok) {
    return { ok: false, data: null, error: res.error, statusCode: res.statusCode };
  }

  const rawData = res.data;
  const collected: CalEventTypeSummary[] = [];

  if (Array.isArray(rawData)) {
    for (const item of rawData) {
      const parsed = parseEventTypeEntry(item);
      if (parsed) collected.push(parsed);
    }
  } else if (rawData && typeof rawData === "object") {
    const groups = (rawData as Record<string, unknown>).eventTypeGroups;
    if (Array.isArray(groups)) {
      for (const group of groups) {
        const eventTypes = (group as Record<string, unknown>)?.eventTypes;
        if (Array.isArray(eventTypes)) {
          for (const item of eventTypes) {
            const parsed = parseEventTypeEntry(item);
            if (parsed) collected.push(parsed);
          }
        }
      }
    }
  }

  return { ok: true, data: collected, error: null, statusCode: res.statusCode };
}

export async function confirmCalBookingRemote(apiKey: string, bookingUid: string): Promise<CalApiResult<unknown>> {
  return calFetch(apiKey, `/bookings/${encodeURIComponent(bookingUid)}/confirm`, {
    method: "POST",
    version: CALCOM_BOOKINGS_VERSION,
    body: {},
  });
}

export async function declineCalBookingRemote(
  apiKey: string,
  bookingUid: string,
  reason: string,
): Promise<CalApiResult<unknown>> {
  return calFetch(apiKey, `/bookings/${encodeURIComponent(bookingUid)}/decline`, {
    method: "POST",
    version: CALCOM_BOOKINGS_VERSION,
    body: { reason: reason || "Horário indisponível pela clínica." },
  });
}

export async function rescheduleCalBookingRemote(
  apiKey: string,
  bookingUid: string,
  startUtcIso: string,
  reschedulingReason?: string,
): Promise<CalApiResult<unknown>> {
  return calFetch(apiKey, `/bookings/${encodeURIComponent(bookingUid)}/reschedule`, {
    method: "POST",
    version: CALCOM_BOOKINGS_VERSION,
    body: {
      start: startUtcIso,
      ...(reschedulingReason ? { reschedulingReason } : {}),
    },
  });
}

export async function cancelCalBookingRemote(
  apiKey: string,
  bookingUid: string,
  cancellationReason: string,
): Promise<CalApiResult<unknown>> {
  return calFetch(apiKey, `/bookings/${encodeURIComponent(bookingUid)}/cancel`, {
    method: "POST",
    version: CALCOM_BOOKINGS_VERSION,
    body: { cancellationReason: cancellationReason || "Cancelado pelo painel administrativo." },
  });
}
