/* Parâmetros de campanha da URL de chegada, repassados ao checkout da Kiwify. Os IDs de clique (fbclid etc.)
   identificam o clique no anúncio: só seguem adiante se a pessoa aceitou os cookies de marketing (src/lib/consent.ts). */

/** Parâmetros que o checkout da Kiwify registra no relatório de vendas. */
export const CAMPAIGN_PARAM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "src",
  "sck",
  "s1",
  "s2",
  "s3",
] as const;

/** IDs de clique de anúncios: só com consentimento de marketing. */
export const CLICK_ID_KEYS = ["fbclid", "gclid", "gbraid", "wbraid"] as const;

const STORAGE_KEY = "sb-campaign";
const MAX_VALUE_LENGTH = 200;
const ALLOWED_KEYS: readonly string[] = [...CAMPAIGN_PARAM_KEYS, ...CLICK_ID_KEYS];

/** Só as chaves permitidas, com valor aparado, não vazio e de até 200 caracteres. */
export function pickCampaignParams(search: string): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const [key, raw] of new URLSearchParams(search)) {
    const value = raw.trim();
    if (ALLOWED_KEYS.includes(key) && value && value.length <= MAX_VALUE_LENGTH) picked[key] = value;
  }
  return picked;
}

/** Guarda a campanha que trouxe a pessoa (a mais recente nesta aba). Sem parâmetros, não mexe no que já existe. */
export function captureCampaignParams(search: string): void {
  const picked = pickCampaignParams(search);
  if (Object.keys(picked).length === 0) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(picked));
  } catch {
    /* Armazenamento bloqueado: a campanha se perde, a página segue normal. */
  }
}

/** Campanha guardada nesta aba; {} se não houver, se estiver inválida ou se o armazenamento estiver bloqueado. */
export function readCampaignParams(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!ALLOWED_KEYS.includes(key) || typeof value !== "string") return {};
      result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

/** Acrescenta os parâmetros à URL do checkout sem sobrescrever os que ela já tem. URL inválida volta igual. */
export function decorateCheckoutUrl(url: string, params: Record<string, string>, allowClickIds: boolean): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const clickIds: readonly string[] = CLICK_ID_KEYS;
  for (const [key, value] of Object.entries(params)) {
    if (!ALLOWED_KEYS.includes(key)) continue;
    if (!allowClickIds && clickIds.includes(key)) continue;
    if (!parsed.searchParams.has(key)) parsed.searchParams.set(key, value);
  }
  return parsed.toString();
}
