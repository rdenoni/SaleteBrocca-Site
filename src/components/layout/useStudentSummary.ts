"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { StudentSummary } from "@/lib/student-summary";

const SUMMARY_URL = "/api/aluno/resumo";
/* Resposta lenta conta como "sem login": o botão de pagamento não pode ficar travado esperando. */
const SUMMARY_TIMEOUT_MS = 4000;

/* Cabeçalho e botões de compra montam juntos: dividem uma só requisição. Ela sai da fila ao terminar, então a
   próxima rota (ou entrar/sair) consulta de novo. */
let inflight: Promise<StudentSummary | null> | null = null;

function loadSummary(): Promise<StudentSummary | null> {
  if (inflight) return inflight;
  const request = fetch(SUMMARY_URL, { cache: "no-store", signal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS) })
    .then((response) => (response.ok ? (response.json() as Promise<StudentSummary>) : null))
    .catch(() => null)
    .finally(() => {
      if (inflight === request) inflight = null;
    });
  inflight = request;
  return request;
}

/* Aluno logado; null sem login ou com erro; undefined enquanto a consulta não volta. O cabeçalho não remonta ao
   navegar, então a consulta se repete a cada rota: entrar e sair atualizam o cabeçalho sem recarregar.
   A consulta fica fora do layout raiz de propósito: ler a sessão ali tornaria todas as páginas públicas dinâmicas. */
export function useStudentSummary(): StudentSummary | null | undefined {
  const pathname = usePathname();
  const [summary, setSummary] = useState<StudentSummary | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    loadSummary().then((data) => {
      if (active) setSummary(data);
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  return summary;
}
