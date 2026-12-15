/** Fim do acesso de uma compra: `months` meses depois de `from`. Sem `months`, o curso não tem prazo (null). */
export function accessExpiresAt(months: number | undefined, from: Date): string | null {
  if (!months) return null;
  const end = new Date(from);
  end.setUTCMonth(end.getUTCMonth() + months);
  return end.toISOString();
}
