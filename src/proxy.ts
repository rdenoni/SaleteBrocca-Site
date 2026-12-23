import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/* Next 16: `proxy` (antes `middleware`). Renova a sessão do Supabase e protege a Área do Aluno e o /dashboard. */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  /* /api/aluno: o resumo do cabeçalho (sino e chip) também renova a sessão, senão o chip some nas páginas públicas
     quando o token vence. */
  matcher: [
    "/area-do-aluno/:path*",
    "/auth/:path*",
    "/loja/:path*",
    "/dashboard/:path*",
    "/api/aluno/:path*",
    "/api/certificados/:path*",
  ],
};
