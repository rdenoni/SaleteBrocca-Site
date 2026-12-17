import "server-only";

import { createHash, randomBytes } from "node:crypto";

/** Token do QR Code: 32 bytes aleatórios em base64url (43 caracteres). Só o hash vai para o banco. */
export function generateVerificationToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashVerificationToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

/** Confere o formato antes de tocar no banco: recusa lixo e tentativas de varrer números. */
export function isVerificationTokenFormat(value: string): boolean {
  return TOKEN_FORMAT.test(value);
}
