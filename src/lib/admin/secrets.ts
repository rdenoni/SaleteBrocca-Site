import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const MANAGED_INTEGRATION_KEYS = [
  {
    key: "HOTMART_WEBHOOK_TOKEN",
    group: "Financeiro (Hotmart)",
    label: "Hotmart Webhook Token (HOTTOK)",
    secret: true,
    generatable: false,
    placeholder: "Cole o HOTTOK gerado na Hotmart",
    help: "Hotmart → Ferramentas → Webhooks. Endpoint: /api/hotmart/webhook",
  },
  {
    key: "MUX_TOKEN_ID",
    group: "Stream (Mux API)",
    label: "Mux Access Token ID",
    secret: false,
    generatable: false,
    placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
    help: "Mux → Settings → Access Tokens (permissão de leitura em Mux Video + Mux Data).",
  },
  {
    key: "MUX_TOKEN_SECRET",
    group: "Stream (Mux API)",
    label: "Mux Access Token Secret",
    secret: true,
    generatable: false,
    placeholder: "Chave secreta do token Mux",
    help: "Gerada junto com o Token ID no painel da Mux.",
  },
  {
    key: "BACKUP_ENCRYPTION_KEY",
    group: "Backup AES-256-GCM & GitHub",
    label: "Chave de Criptografia AES-256-GCM",
    secret: true,
    generatable: true,
    placeholder: "Mínimo 32 caracteres aleatórios",
    help: "Criptografa e abre os backups .sbbak.enc. Guarde uma cópia fora do sistema: sem ela o backup não abre.",
  },
  {
    key: "GITHUB_BACKUP_TOKEN",
    group: "Backup AES-256-GCM & GitHub",
    label: "GitHub Fine-Grained Token (repo privado)",
    secret: true,
    generatable: false,
    placeholder: "github_pat_...",
    help: "Permissão Contents: Read & Write apenas em um repositório PRIVADO dedicado.",
  },
  {
    key: "GITHUB_BACKUP_REPO",
    group: "Backup AES-256-GCM & GitHub",
    label: "Repositório Privado de Backup",
    secret: false,
    generatable: false,
    placeholder: "rdenoni/salete-brocca-backups",
    help: "Formato dono/repositorio. Nunca use o repositório público do site.",
  },
  {
    key: "RESEND_API_KEY",
    group: "ADM E-mails (Resend)",
    label: "Resend API Key",
    secret: true,
    generatable: false,
    placeholder: "re_...",
    help: "Chave Full access da Resend (envia respostas e lê os e-mails recebidos), com domínio saletebrocca.com verificado.",
  },
  {
    key: "ADMIN_FROM_EMAIL",
    group: "ADM E-mails (Resend)",
    label: "E-mail Remetente Padrão",
    secret: false,
    generatable: false,
    placeholder: "contato@saletebrocca.com",
    help: "Endereço exibido como remetente ao responder e-mails pelo painel.",
  },
  {
    key: "ADMIN_EMAIL_INBOUND_TOKEN",
    group: "ADM E-mails (Resend)",
    label: "Token do Webhook de Entrada de E-mails",
    secret: true,
    generatable: true,
    placeholder: "Token aleatório para x-inbound-token",
    help: "Protege o endpoint /api/admin/emails/inbound contra envios não autorizados.",
  },
  {
    key: "RESEND_INBOUND_WEBHOOK_SECRET",
    group: "ADM E-mails (Resend)",
    label: "Segredo do Webhook de E-mails Recebidos (Resend)",
    secret: true,
    generatable: false,
    placeholder: "whsec_...",
    help: "Signing secret do webhook email.received no Resend, apontado para /api/admin/emails/inbound.",
  },
  {
    key: "CALCOM_API_KEY",
    group: "Agenda (Cal.com)",
    label: "Cal.com API Key (v2)",
    secret: true,
    generatable: false,
    placeholder: "cal_live_...",
    help: "Cal.com → Settings → Developer → API Keys. Usada para listar, confirmar, recusar, remarcar e cancelar agendamentos.",
  },
  {
    key: "CALCOM_WEBHOOK_SECRET",
    group: "Agenda (Cal.com)",
    label: "Cal.com Webhook Secret",
    secret: true,
    generatable: true,
    placeholder: "Segredo HMAC (X-Cal-Signature-256)",
    help: "Cal.com → Settings → Developer → Webhooks. Endpoint: /api/calcom/webhook",
  },
  {
    key: "DASHBOARD_SYNC_TOKEN",
    group: "Biblioteca do projeto (/dashboard)",
    label: "Token de sincronização do computador",
    secret: true,
    generatable: false,
    placeholder: "Cole o token criado no computador",
    help: "Criado pelo CONFIGURAR DASHBOARD ONLINE.bat, que já o deixa copiado. Só atualiza o catálogo do /dashboard.",
  },
] as const;

export type ManagedIntegrationKey = (typeof MANAGED_INTEGRATION_KEYS)[number]["key"];

export interface IntegrationFieldStatus {
  key: ManagedIntegrationKey;
  group: string;
  label: string;
  secret: boolean;
  generatable: boolean;
  placeholder: string;
  help: string;
  source: "env" | "panel" | "none";
  preview: string;
}

const STORAGE_KEY = "integration_secrets";

function deriveMasterKey(): Buffer {
  const seed =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    "salete-brocca-local-dev";
  return createHash("sha256").update(`sb-secrets-v1::${seed}`).digest();
}

export function sealSecretValue(plaintext: string): string {
  const key = deriveMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

function unsealSecretValue(stored: string): string {
  if (!stored.startsWith("enc:v1:")) return stored;
  const parts = stored.split(":");
  if (parts.length !== 5) return "";
  try {
    const key = deriveMasterKey();
    const iv = Buffer.from(parts[2], "base64");
    const tag = Buffer.from(parts[3], "base64");
    const enc = Buffer.from(parts[4], "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

/* Falha de leitura vira erro: "não li" é diferente de "não há chave". */
async function readPanelSecretsMap(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return {};
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("site_settings").select("value").eq("key", STORAGE_KEY).maybeSingle();
  if (error) throw new Error(`Não foi possível ler as chaves salvas no painel (${error.message}).`);
  const raw = (data?.value ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && v.trim()) {
      const plain = unsealSecretValue(v);
      if (plain) out[k] = plain;
    }
  }
  return out;
}

/* Para webhooks, login e formulários: sem leitura, a integração fica "não configurada" (recusa). */
async function loadPanelSecretsMap(): Promise<Record<string, string>> {
  return readPanelSecretsMap().catch(() => ({}));
}

interface SecretReadOptions {
  /** Propaga a falha de leitura em vez de tratar como chave ausente. */
  strict?: boolean;
}

export async function getRuntimeSecrets(
  keys?: readonly ManagedIntegrationKey[],
  options?: SecretReadOptions,
): Promise<Record<string, string>> {
  const panelMap = await (options?.strict ? readPanelSecretsMap() : loadPanelSecretsMap());
  const targetKeys = keys ?? MANAGED_INTEGRATION_KEYS.map((item) => item.key);
  const resolved: Record<string, string> = {};

  for (const key of targetKeys) {
    const envVal = process.env[key]?.trim();
    if (envVal) {
      resolved[key] = envVal;
    } else if (panelMap[key]) {
      resolved[key] = panelMap[key];
    }
  }
  return resolved;
}

export async function getRuntimeSecret(key: ManagedIntegrationKey, options?: SecretReadOptions): Promise<string> {
  const envVal = process.env[key]?.trim();
  if (envVal) return envVal;
  return (await getRuntimeSecrets([key], options))[key] ?? "";
}

function maskValue(value: string, isSecret: boolean): string {
  if (!value) return "";
  if (!isSecret) return value;
  if (value.length <= 6) return "••••••";
  return `••••••••${value.slice(-4)}`;
}

export async function getIntegrationFieldsStatus(): Promise<readonly IntegrationFieldStatus[]> {
  const panelMap = await readPanelSecretsMap();
  return MANAGED_INTEGRATION_KEYS.map((item) => {
    const envVal = process.env[item.key]?.trim() ?? "";
    const panelVal = panelMap[item.key] ?? "";
    const source = envVal ? "env" : panelVal ? "panel" : "none";
    const activeVal = envVal || panelVal;
    return {
      key: item.key,
      group: item.group,
      label: item.label,
      secret: item.secret,
      generatable: item.generatable,
      placeholder: item.placeholder,
      help: item.help,
      source,
      preview: maskValue(activeVal, item.secret),
    };
  });
}
