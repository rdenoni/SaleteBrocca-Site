import { NextResponse } from "next/server";
import { adminDatabaseReady, getAdminCertificatePdfUrl, UUID } from "@/lib/admin/certificates";
import { requireAdmin } from "@/lib/admin/auth";

/* Só administradores: abre o PDF do certificado (qualquer status) por uma URL assinada de 60 s. */
export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin("/admin/certificados");
  const { id } = await context.params;
  const headers = { "Cache-Control": "no-store" };

  if (!adminDatabaseReady(session.mode)) {
    return NextResponse.json({ error: "Disponível apenas com Supabase conectado." }, { status: 503, headers });
  }
  if (!UUID.test(id)) return NextResponse.json({ error: "Certificado não encontrado." }, { status: 404, headers });

  const result = await getAdminCertificatePdfUrl(id);
  if ("error" in result) {
    return result.error === "not-found"
      ? NextResponse.json({ error: "Certificado não encontrado." }, { status: 404, headers })
      : NextResponse.json({ error: "Não foi possível abrir o PDF agora." }, { status: 502, headers });
  }
  return NextResponse.redirect(result.url, { status: 302, headers });
}
