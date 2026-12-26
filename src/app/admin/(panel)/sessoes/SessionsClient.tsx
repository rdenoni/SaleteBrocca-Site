"use client";

import { Ban, Trash2, XCircle } from "lucide-react";
import { useActionState, useEffect, useRef, type FormEvent } from "react";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import type { AdminSessionsSnapshot } from "@/lib/admin/sessions";
import { blockSessionIpAction, cleanupOldSessionsAction, revokeSessionAction } from "./actions";
import styles from "../cms.module.css";

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

const STATUS_LABEL: Record<string, string> = {
  active: "Online",
  idle: "Ocioso",
  revoked: "Encerrada",
};

const INITIAL_STATE: AdminActionState = { status: "idle", message: "" };

/* Pede confirmação antes de encerrar várias sessões ou a do próprio admin. */
function confirmRevoke(event: FormEvent<HTMLFormElement>, email: string, all: boolean, endsOwn: boolean) {
  if (!all && !endsOwn) return;
  const question = all ? `Encerrar todas as sessões de ${email}?` : "Encerrar esta sessão?";
  const warning = endsOwn ? " Isso inclui a sua sessão atual: você precisará entrar de novo." : "";
  if (!window.confirm(question + warning)) event.preventDefault();
}

export function SessionsClient({ snapshot }: { snapshot: AdminSessionsSnapshot }) {
  const [revokeState, revokeAction, revokePending] = useActionState(revokeSessionAction, INITIAL_STATE);
  const [blockState, blockAction, blockPending] = useActionState(blockSessionIpAction, INITIAL_STATE);
  const [cleanupState, cleanupAction, cleanupPending] = useActionState(cleanupOldSessionsAction, INITIAL_STATE);
  const feedback = [revokeState, blockState, cleanupState].filter((state) => state.status !== "idle");
  /* A lista é longa: traz o aviso para a tela depois de cada ação. */
  const feedbackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    feedbackRef.current?.scrollIntoView({ block: "nearest" });
  }, [revokeState, blockState, cleanupState]);

  return (
    <div className={styles.stack}>
      <header className={styles.headerCard}>
        <h1 className={styles.title}>Sessões Ativas</h1>
        <p className={styles.subtitle}>
          Rastreamento de sessões via heartbeat (<code>/api/session/heartbeat</code>) com IP, dispositivo, localização e
          coordenadas aproximadas via cabeçalho nativo da Netlify.
        </p>
      </header>

      <section aria-label="Resumo de sessões" className={styles.kpiStrip}>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Online agora</span>
          <p className={styles.kpiBoxValue}>{snapshot.activeCount}</p>
        </article>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Ociosas</span>
          <p className={styles.kpiBoxValue}>{snapshot.idleCount}</p>
        </article>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Total registradas</span>
          <p className={styles.kpiBoxValue}>{snapshot.totalCount}</p>
        </article>
      </section>

      <section className={styles.panel} aria-label="Tabela de sessões">
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Sessões no site</h2>
          <form action={cleanupAction}>
            <button type="submit" className={styles.secondaryBtn} disabled={cleanupPending}>
              <Trash2 size={15} aria-hidden="true" />
              <span>Limpar sessões &gt; 6 meses</span>
            </button>
          </form>
        </div>

        <div ref={feedbackRef}>
          {feedback.map((state, index) => (
            <p
              key={index}
              role={state.status === "ok" ? "status" : "alert"}
              className={`${styles.feedback} ${state.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
            >
              {state.message}
            </p>
          ))}
        </div>
        <p className={styles.hint}>
          &ldquo;Encerrar todas&rdquo; vale para todos os aparelhos do usuário, inclusive os que não aparecem na lista.
          Registros antigos, sem identificação da sessão, só permitem essa opção.
        </p>

        <p className={styles.hint}>
          Há uma linha para cada IP e dispositivo de uma sessão, e &ldquo;Encerrar&rdquo; em qualquer uma delas encerra a
          sessão inteira. Depois de encerrada, uma cópia do token de acesso ainda pode funcionar direto na API de dados
          até ele expirar (cerca de 1 h).
        </p>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Status</th>
                <th>Usuário</th>
                <th>IP</th>
                <th>Dispositivo</th>
                <th>Localização</th>
                <th>Coordenadas</th>
                <th>Última Atividade</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.sessions.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    {snapshot.mode === "demo"
                      ? "Conecte o Supabase para monitorar sessões ativas em tempo real."
                      : "Nenhuma sessão registrada ainda."}
                  </td>
                </tr>
              ) : (
                snapshot.sessions.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className={`${styles.pill} ${item.status === "active" ? styles.pillActive : ""}`}>
                        {STATUS_LABEL[item.status] ?? item.status}
                      </span>
                    </td>
                    <td>
                      {item.userEmail}
                      {item.isCurrent ? " (sua sessão atual)" : null}
                    </td>
                    <td>
                      <code>{item.ipAddress}</code>
                    </td>
                    <td>{item.deviceLabel}</td>
                    <td>{item.location}</td>
                    <td>
                      <code>{item.coordinates}</code>
                    </td>
                    <td>{formatDateTime(item.lastSeenAt)}</td>
                    <td>
                      <div className={styles.actionRow}>
                        {item.hasUser && item.hasAuthSession && item.status !== "revoked" ? (
                          <form
                            action={revokeAction}
                            onSubmit={(event) => confirmRevoke(event, item.userEmail, false, item.isCurrent)}
                          >
                            <input type="hidden" name="id" value={item.id} />
                            <button type="submit" className={styles.miniBtn} disabled={revokePending}>
                              <XCircle size={13} aria-hidden="true" />
                              <span>Encerrar</span>
                            </button>
                          </form>
                        ) : null}
                        {item.hasUser ? (
                          <form
                            action={revokeAction}
                            onSubmit={(event) => confirmRevoke(event, item.userEmail, true, item.isOwnUser)}
                          >
                            <input type="hidden" name="id" value={item.id} />
                            <input type="hidden" name="scope" value="all" />
                            <button type="submit" className={styles.miniBtn} disabled={revokePending}>
                              <XCircle size={13} aria-hidden="true" />
                              <span>Encerrar todas</span>
                            </button>
                          </form>
                        ) : null}
                        <form action={blockAction}>
                          <input type="hidden" name="ipAddress" value={item.ipAddress} />
                          <button type="submit" className={`${styles.miniBtn} ${styles.miniBtnDanger}`} disabled={blockPending}>
                            <Ban size={13} aria-hidden="true" />
                            <span>Bloquear IP</span>
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
