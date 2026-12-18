/* Validação das configurações da página /atendimento. Sem imports: serve ao painel, à página e aos testes. */

export interface Professional {
  name: string;
  role: string;
  place: string;
  contactUrl: string;
}

/* A agenda entra por iframe e o CSP (next.config.ts, frame-src) só libera estes endereços. */
export const AGENDA_HOSTS = ["calendly.com", "cal.com", "calendar.google.com", "calendar.app.google"] as const;
export const MAX_PROFESSIONALS = 24;

function parseUrl(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

/** Link da agenda (Calendly, Cal.com, Google Agenda): só https e só os hosts liberados. Vazio ou inválido = null. */
export function parseAgendaUrl(value: unknown): string | null {
  const url = parseUrl(value);
  if (!url || url.protocol !== "https:" || url.username || url.password) return null;
  const allowed = AGENDA_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  return allowed ? url.toString() : null;
}

/** Contato do profissional: https ou e-mail. Qualquer outro esquema (javascript:, data:) é recusado. */
export function parseContactUrl(value: unknown): string | null {
  const url = parseUrl(value);
  if (!url) return null;
  if (url.protocol === "https:" && !url.username && !url.password) return url.toString();
  if (url.protocol === "mailto:" && url.pathname.includes("@")) return url.toString();
  return null;
}

/** Linhas no formato "Nome | Função | Cidade | Contato". Devolve só as válidas e os números das linhas recusadas. */
export function parseProfessionalsText(text: string): { items: Professional[]; rejectedLines: number[] } {
  const items: Professional[] = [];
  const rejectedLines: number[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const [name = "", role = "", place = "", contact = ""] = line.split("|").map((part) => part.trim());
    const contactUrl = parseContactUrl(contact);
    const valid = name && name.length <= 120 && role.length <= 120 && place.length <= 120 && contactUrl;
    if (valid && items.length < MAX_PROFESSIONALS) items.push({ name, role, place, contactUrl });
    else rejectedLines.push(index + 1);
  });
  return { items, rejectedLines };
}

export function professionalsToText(items: readonly Professional[]): string {
  return items.map((p) => [p.name, p.role, p.place, p.contactUrl].join(" | ")).join("\n");
}

/** Lê o valor salvo em `site_settings` descartando o que não passar na validação (nunca quebra a página). */
export function parseAtendimentoSettings(value: unknown): { agendaUrl: string | null; professionals: Professional[] } {
  const raw = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const list = Array.isArray(raw.professionals) ? raw.professionals : [];
  const professionals = list.flatMap((entry): Professional[] => {
    const p = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const str = (key: string) => (typeof p[key] === "string" ? (p[key] as string).trim().slice(0, 120) : "");
    const contactUrl = parseContactUrl(p.contactUrl);
    return str("name") && contactUrl ? [{ name: str("name"), role: str("role"), place: str("place"), contactUrl }] : [];
  });
  return { agendaUrl: parseAgendaUrl(raw.agendaUrl), professionals: professionals.slice(0, MAX_PROFESSIONALS) };
}
