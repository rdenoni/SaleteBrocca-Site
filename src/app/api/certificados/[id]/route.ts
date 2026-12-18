import { NextResponse } from "next/server";
import { COURSES_PATH, loginPathWithNext } from "@/lib/auth-paths";
import { getCertificateDownloadUrl } from "@/lib/certificates/issue";
import { getStudentSession, isDemoMode } from "@/lib/content/student";
import { checkRateLimit } from "@/lib/security/rate-limit";

/* PDF do certificado: ?modo=ver (abre no navegador) ou ?modo=baixar. Confere sessão e dono a cada pedido e
   redireciona para uma URL assinada de 60 s. Por aluno: nunca em cache. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEADERS = { "Cache-Control": "no-store" } as const;
const TEXT = { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } as const;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

interface CertificateRouteContext {
  params: Promise<{ id: string }>;
}

function text(message: string, status: number, extra: Record<string, string> = {}) {
  return new NextResponse(message, { status, headers: { ...TEXT, ...extra } });
}

export async function GET(request: Request, { params }: CertificateRouteContext) {
  if (isDemoMode()) return text("Download indisponível no momento", 503);
  const session = await getStudentSession();
  if (!session) {
    return NextResponse.redirect(new URL(loginPathWithNext(COURSES_PATH), request.url), { status: 303, headers: HEADERS });
  }

  const limit = checkRateLimit(`certificado:${session.userId}`, RATE_LIMIT, RATE_WINDOW_MS);
  if (!limit.allowed) {
    return text("Muitos pedidos em pouco tempo. Aguarde um minuto e tente novamente.", 429, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const mode = new URL(request.url).searchParams.get("modo") ?? "ver";
  if (mode !== "ver" && mode !== "baixar") return text("Certificado não encontrado", 404);

  const { id } = await params;
  const result = await getCertificateDownloadUrl(id, session.userId, mode === "baixar" ? "download" : "inline");
  if (result.ok) return NextResponse.redirect(result.url, { status: 303, headers: HEADERS });
  /* Dono errado, inexistente e revogado têm a mesma resposta: não revela certificados de outras pessoas. */
  if (result.reason === "not-found") return text("Certificado não encontrado", 404);
  return text("Não foi possível abrir o certificado agora. Tente novamente em instantes.", 503);
}
