"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { StudentSummary } from "@/lib/student-summary";

const SUMMARY_URL = "/api/aluno/resumo";

/* Aluno logado, ou null (sem login, carregando ou erro: o cabeçalho mostra a pílula de sempre). O cabeçalho não
   remonta ao navegar, então a consulta se repete a cada rota: entrar e sair atualizam o cabeçalho sem recarregar.
   A consulta fica fora do layout raiz de propósito: ler a sessão ali tornaria todas as páginas públicas dinâmicas. */
export function useStudentSummary(): StudentSummary | null {
  const pathname = usePathname();
  const [summary, setSummary] = useState<StudentSummary | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(SUMMARY_URL, { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<StudentSummary>) : null))
      .then((data) => setSummary(data))
      .catch(() => {
        if (!controller.signal.aborted) setSummary(null);
      });
    return () => controller.abort();
  }, [pathname]);

  return summary;
}
