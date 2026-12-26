/* Sem "server-only" para o teste importar (como resend-inbound.ts); node:crypto já o prende ao servidor. */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";

export interface EncryptedBackupEnvelope {
  format: "salete-brocca-backup-v1" | "salete-brocca-backup-v2";
  algorithm: "aes-256-gcm";
  /** Só na v1: amarrava o arquivo à URL do projeto Supabase. */
  instanceFingerprint?: string;
  /** Só na v2. */
  saltBase64?: string;
  createdAt: string;
  ivBase64: string;
  authTagBase64: string;
  ciphertextBase64: string;
  sha256: string;
}

function requireSecret(secretOverride?: string): string {
  const secret = (secretOverride ?? process.env.BACKUP_ENCRYPTION_KEY)?.trim();
  if (!secret || secret.length < 16) {
    throw new Error("BACKUP_ENCRYPTION_KEY não está configurada (configure em Variáveis & Chaves ou na Netlify).");
  }
  return secret;
}

/* Recusa gerar por cima de uma chave que já existe (mesmo ilegível): os backups antigos só abrem com ela. */
export function backupKeyGenerateRefusal(envValue?: string, storedValue?: string): string | null {
  if (envValue?.trim()) {
    return "Já existe uma BACKUP_ENCRYPTION_KEY na Netlify. Nada foi alterado.";
  }
  if (storedValue) {
    return "Já existe uma chave salva no painel. Nada foi alterado. Para trocá-la, cole a nova no campo, marque a confirmação e clique em Salvar (os backups antigos continuam exigindo a chave antiga).";
  }
  return null;
}

/* Salvar por cima ou limpar uma chave salva (mesmo ilegível) só com confirmação explícita. */
export function backupKeyChangeRefusal(storedValue: string | undefined, confirmed: boolean): string | null {
  if (!storedValue || confirmed) return null;
  return "Nada foi alterado. Trocar ou remover a chave salva torna os backups antigos ilegíveis sem a chave atual. Guarde uma cópia dela, marque a confirmação e tente de novo.";
}

/* v1: a chave depende da URL do Supabase. Mantida só para abrir arquivos antigos. */
function getV1KeyAndFingerprint(secret: string): { key: Buffer; fingerprint: string } {
  const instanceSalt = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "local-instance";
  const key = createHash("sha256").update(`${secret}::${instanceSalt}`).digest();
  const fingerprint = createHash("sha256").update(`fp::${instanceSalt}`).digest("hex").slice(0, 16);
  return { key, fingerprint };
}

export function encryptBackupPayload(plaintextJson: string, secretOverride?: string): EncryptedBackupEnvelope {
  const salt = randomBytes(16);
  const key = scryptSync(requireSecret(secretOverride), salt, 32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextJson, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const sha256 = createHash("sha256").update(encrypted).digest("hex");

  return {
    format: "salete-brocca-backup-v2",
    algorithm: "aes-256-gcm",
    saltBase64: salt.toString("base64"),
    createdAt: new Date().toISOString(),
    ivBase64: iv.toString("base64"),
    authTagBase64: authTag.toString("base64"),
    ciphertextBase64: encrypted.toString("base64"),
    sha256,
  };
}

export function decryptBackupPayload(envelope: EncryptedBackupEnvelope, secretOverride?: string): string {
  const isV1 = envelope.format === "salete-brocca-backup-v1";
  if ((!isV1 && envelope.format !== "salete-brocca-backup-v2") || envelope.algorithm !== "aes-256-gcm") {
    throw new Error("Formato de arquivo de backup não suportado.");
  }
  const secret = requireSecret(secretOverride);
  let key: Buffer;
  if (isV1) {
    const v1 = getV1KeyAndFingerprint(secret);
    if (envelope.instanceFingerprint !== v1.fingerprint) {
      throw new Error("Este backup antigo (v1) só abre com a URL do projeto Supabase onde foi criado.");
    }
    key = v1.key;
  } else {
    key = scryptSync(secret, Buffer.from(envelope.saltBase64 ?? "", "base64"), 32);
  }
  const iv = Buffer.from(envelope.ivBase64, "base64");
  const authTag = Buffer.from(envelope.authTagBase64, "base64");
  const ciphertext = Buffer.from(envelope.ciphertextBase64, "base64");

  const actualHash = createHash("sha256").update(ciphertext).digest("hex");
  if (actualHash !== envelope.sha256) {
    throw new Error("Integridade do arquivo comprometida (checksum SHA-256 inválido).");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Chave incorreta ou arquivo corrompido.");
  }
}
