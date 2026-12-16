/* Leitura defensiva do webhook da Kiwify. Confirmados na documentação: `order_id`, `order_status` e
   `webhook_event_type`. Os nomes do produto, do cliente e dos valores (`Commissions.*`) NÃO estão na documentação
   oficial: vêm de integrações reais e do "Testar webhook"; vários caminhos são aceitos até que um evento real
   confirme o formato (ver docs/08-VENDAS-KIWIFY.md). */

export interface KiwifyEvent {
  orderId: string;
  /** `webhook_event_type`; "abandoned_cart" quando o campo não vem (carrinho abandonado). */
  eventType: string;
  orderStatus: string | null;
  productId: string | null;
  /** Minúsculo e sem espaços nas pontas; null se ausente ou inválido. */
  email: string | null;
  /** `Customer.full_name`. Dado pessoal: só vai para `transactions`/`leads`, nunca para `kiwify_events`. */
  customerName: string | null;
  /** `Product.product_name`. */
  productName: string | null;
  /** `Commissions.*` como vieram (sem converter a unidade); não são dado pessoal. */
  commissions: KiwifyCommissions;
  /** `approved_date`/`created_at` em ISO, só quando trazem fuso explícito; null caso contrário. */
  occurredAt: string | null;
}

export interface KiwifyCommissions {
  /** `charge_amount`: total cobrado do cliente. */
  chargeAmount: number | null;
  /** `kiwify_fee`: taxa da Kiwify. */
  kiwifyFee: number | null;
  /** `my_commission`: líquido do produtor. */
  myCommission: number | null;
  /** true quando algum valor veio como texto com ponto ("598.00"): o número perde o decimal, então a unidade é reais. */
  rawHasDecimal?: true;
}

export interface KiwifyAmountsCents {
  gross: number | null;
  fee: number | null;
  net: number | null;
}

const MAX_FIELD_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ABANDONED_CART_EVENT = "abandoned_cart";

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : null;
}

function asText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text !== "" && text.length <= MAX_FIELD_LENGTH ? text : null;
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    const text = asText(value);
    if (text) return text;
  }
  return null;
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(email) ? email : null;
}

function asAmount(value: unknown): number | null {
  const amount = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0 ? amount : null;
}

/* Só aceita data com fuso explícito (Z ou ±hh:mm): "2026-11-17 12:00" sem fuso seria um palpite. */
const ISO_WITH_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

function asInstant(...values: unknown[]): string | null {
  for (const value of values) {
    const text = asText(value);
    if (!text || !ISO_WITH_ZONE.test(text)) continue;
    const time = Date.parse(text);
    if (Number.isFinite(time)) return new Date(time).toISOString();
  }
  return null;
}

function rawHasDecimalPoint(commissions: JsonObject | null): boolean {
  return [commissions?.charge_amount, commissions?.kiwify_fee, commissions?.my_commission].some(
    (value) => typeof value === "string" && value.includes("."),
  );
}

/* shortcut: a unidade de `Commissions.*` no webhook não está na documentação oficial. Integrações reais leem
   `my_commission / 100` (centavos: amount 990, my_commission 652 = R$ 6,52); a API REST devolve reais com decimais
   (598, 56.25, 541.75). Regra, decidida UMA vez por evento: se algum valor tem parte decimal (ou veio como texto com
   ponto), os três são reais; senão os três são centavos inteiros. Reais sem nenhum decimal (ex.: 598, 50, 548) seriam
   lidos como centavos: trocar por conversão fixa quando o primeiro webhook real confirmar a unidade (os valores crus
   ficam em `kiwify_events.payload`). */
/** Valores de `Commissions` em centavos (cada um null se ausente). `orderId` só serve ao aviso de log. */
export function commissionsInCents(commissions: KiwifyCommissions, orderId?: string): KiwifyAmountsCents {
  const { chargeAmount, kiwifyFee, myCommission } = commissions;
  const inReais =
    commissions.rawHasDecimal === true ||
    [chargeAmount, kiwifyFee, myCommission].some((value) => value !== null && !Number.isInteger(value));
  const toCents = (amount: number | null): number | null =>
    amount === null ? null : inReais ? Math.round(amount * 100) : amount;
  const amounts = { gross: toCents(chargeAmount), fee: toCents(kiwifyFee), net: toCents(myCommission) };
  if (amounts.gross !== null && amounts.fee !== null && amounts.net !== null) {
    if (Math.abs(amounts.gross - amounts.fee - amounts.net) > 1) {
      console.warn(`kiwify: valores não fecham (bruto != taxa + líquido), pedido ${orderId ?? "?"}`);
    }
  }
  return amounts;
}

/** null quando o corpo não é um objeto ou não traz `order_id` (nada a registrar). */
export function parseKiwifyPayload(body: unknown): KiwifyEvent | null {
  const root = asObject(body);
  if (!root) return null;

  const orderId = asText(root.order_id);
  if (!orderId) return null;

  const productUpper = asObject(root.Product);
  const productLower = asObject(root.product);
  const customerUpper = asObject(root.Customer);
  const customerLower = asObject(root.customer);
  const commissions = asObject(root.Commissions) ?? asObject(root.commissions);

  return {
    orderId,
    eventType: asText(root.webhook_event_type) ?? ABANDONED_CART_EVENT,
    orderStatus: asText(root.order_status),
    // Product.product_id → product_id → product.id (e product.product_id, caso o nome venha em minúsculo).
    productId: firstText(productUpper?.product_id, root.product_id, productLower?.id, productLower?.product_id),
    // Customer.email → customer.email.
    email: normalizeEmail(customerUpper?.email) ?? normalizeEmail(customerLower?.email),
    customerName: firstText(customerUpper?.full_name, customerLower?.full_name, customerUpper?.name, customerLower?.name),
    productName: firstText(productUpper?.product_name, productLower?.product_name, productLower?.name),
    commissions: {
      chargeAmount: asAmount(commissions?.charge_amount),
      kiwifyFee: asAmount(commissions?.kiwify_fee),
      myCommission: asAmount(commissions?.my_commission),
      ...(rawHasDecimalPoint(commissions) ? { rawHasDecimal: true as const } : {}),
    },
    occurredAt: asInstant(root.approved_date, root.created_at),
  };
}
