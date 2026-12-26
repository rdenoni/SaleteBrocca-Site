"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { isPublicStudentPath } from "@/lib/auth-paths";

const HEARTBEAT_URL = "/api/session/heartbeat";
const HEARTBEAT_INTERVAL_MS = 60_000;
/* Fora do componente: vale de uma rota para a outra. */
let wasSignedIn = false;

/* Telemetria de fundo para /admin/sessoes: avisa o servidor que a pessoa logada está no site. Sem login (ou com a sessão encerrada no Auth) a rota
   responde 401 e paramos até a próxima rota (entrar costuma mudar de página). Se antes havia login, o 401 (ou o 403)
   significa que a sessão acabou: recarrega para a tela refletir. Falhas de rede são ignoradas. */
export function SessionHeartbeat() {
  const pathname = usePathname();

  useEffect(() => {
    /* "Sair" termina numa tela de login: zera a lembrança para o 401 esperado não recarregar a página. */
    if (isPublicStudentPath(pathname) || pathname === "/admin/login") {
      wasSignedIn = false;
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const beat = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const response = await fetch(HEARTBEAT_URL, { method: "POST", credentials: "same-origin", cache: "no-store" });
        if (stopped) return; /* resposta atrasada da rota anterior */
        if (response.ok) wasSignedIn = true;
        if (response.status === 401 || response.status === 403) {
          stop();
          if (wasSignedIn) {
            wasSignedIn = false;
            window.location.reload();
          }
        }
      } catch {
        /* rede indisponível: tenta de novo no próximo ciclo */
      }
    };
    const stop = () => {
      stopped = true;
      clearInterval(timer);
    };

    void beat();
    timer = setInterval(() => void beat(), HEARTBEAT_INTERVAL_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", beat);
    };
  }, [pathname]);

  return null;
}
