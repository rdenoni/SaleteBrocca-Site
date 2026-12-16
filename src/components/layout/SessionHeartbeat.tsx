"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const HEARTBEAT_URL = "/api/session/heartbeat";
const HEARTBEAT_INTERVAL_MS = 60_000;

/* Telemetria de fundo para /admin/sessoes: avisa o servidor que a pessoa logada está no site. Sem login a rota
   responde 401 e paramos até a próxima rota (entrar costuma mudar de página); 403 = sessão encerrada pelo admin. Falhas de rede são ignoradas. */
export function SessionHeartbeat() {
  const pathname = usePathname();

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const beat = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const response = await fetch(HEARTBEAT_URL, { method: "POST", credentials: "same-origin", cache: "no-store" });
        if (response.status === 401) stop();
        if (response.status === 403) {
          /* Sessão encerrada pelo administrador: o servidor já saiu da conta; recarrega para refletir. */
          stop();
          window.location.reload();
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
