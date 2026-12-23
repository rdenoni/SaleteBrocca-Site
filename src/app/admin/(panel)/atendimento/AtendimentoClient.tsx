"use client";

import { Calendar, Save } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { AGENDA_HOSTS } from "@/lib/atendimento/parse";
import { CAL_STATUS_LABELS, TRIAGE_STATUS_LABELS } from "@/lib/calcom/normalize";
import type { AdminCalcomBookingRow } from "@/lib/calcom/sync";
import { saveAtendimentoAction } from "./actions";
import styles from "../cms.module.css";

const INITIAL_STATE: AdminActionState = { status: "idle", message: "" };

interface AtendimentoClientProps {
  agendaUrl: string;
  professionals: string;
  bookings?: readonly AdminCalcomBookingRow[];
  apiConfigured?: boolean;
}

function formatDateTimeBr(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function AtendimentoClient({
  agendaUrl,
  professionals,
  bookings = [],
  apiConfigured = false,
}: AtendimentoClientProps) {
  const [state, action, pending] = useActionState(saveAtendimentoAction, INITIAL_STATE);

  return (
    <div className={styles.stack}>
      <header className={styles.headerCard}>
        <div className={styles.panelHead}>
          <div>
            <h1 className={styles.title}>Atendimento</h1>
            <p className={styles.subtitle}>
              Agenda de horários e profissionais habilitados da página pública /atendimento. A lista de espera chega no CRM
              com a tag &quot;lista-de-espera&quot;.
            </p>
          </div>
          <Link href="/admin/agendamentos" className={styles.secondaryBtn}>
            <Calendar size={15} aria-hidden="true" />
            <span>Administrar demandas Cal.com</span>
          </Link>
        </div>
      </header>

      <section className={styles.panel} aria-labelledby="atendimento-config">
        <div className={styles.panelHead}>
          <h2 id="atendimento-config" className={styles.panelTitle}>
            Configuração da página
          </h2>
        </div>

        <form action={action} className={styles.itemCard}>
          <label className={styles.itemTitle} htmlFor="agendaUrl">
            Link da agenda (Calendly, Cal.com ou Google Agenda)
          </label>
          <input
            id="agendaUrl"
            name="agendaUrl"
            type="url"
            defaultValue={agendaUrl}
            placeholder="https://calendly.com/seu-usuario/sessao"
            className={styles.input}
            aria-describedby="agendaUrl-ajuda"
          />
          <p id="agendaUrl-ajuda" className={styles.subtitle}>
            Aceita só https dos endereços {AGENDA_HOSTS.join(", ")}. Vazio: a página mostra o botão do WhatsApp no lugar da
            agenda.
          </p>

          <label className={styles.itemTitle} htmlFor="professionals">
            Profissionais habilitados (um por linha)
          </label>
          <textarea
            id="professionals"
            name="professionals"
            defaultValue={professionals}
            rows={8}
            placeholder="Nome | Função e registro | Cidade · online | https://wa.me/55..."
            className={styles.textarea}
            aria-describedby="professionals-ajuda"
          />
          <p id="professionals-ajuda" className={styles.subtitle}>
            Formato: Nome | Função | Cidade | Contato (https:// ou mailto:). Sem profissionais, a seção some da página.
            Publique só quem concluiu a assessoria e autorizou a divulgação.
          </p>

          {state.status !== "idle" ? (
            <p role="status" className={`${styles.feedback} ${state.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}>
              {state.message}
            </p>
          ) : null}
          <div className={styles.formActions}>
            <button type="submit" className={styles.primaryBtn} disabled={pending}>
              <Save size={15} aria-hidden="true" />
              <span>{pending ? "Salvando..." : "Salvar e publicar"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panel} aria-labelledby="compromissos-calcom">
        <div className={styles.panelHead}>
          <div>
            <h2 id="compromissos-calcom" className={styles.panelTitle}>
              Compromissos marcados ({bookings.length})
            </h2>
            <p className={styles.hint}>
              Resumo dos agendamentos recebidos pelo Cal.com e demandas manuais. Para remarcar, cancelar ou fazer
              triagem, abra a aba Agenda (Cal.com).
            </p>
          </div>
          <Link href="/admin/agendamentos" className={styles.primaryBtn}>
            <Calendar size={15} aria-hidden="true" />
            <span>Abrir painel completo</span>
          </Link>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Data / Horário</th>
                <th>Paciente</th>
                <th>Contato</th>
                <th>Compromisso</th>
                <th>Status Cal.com</th>
                <th>Triagem</th>
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    {apiConfigured
                      ? "Nenhum compromisso marcado encontrado no Cal.com até o momento."
                      : "Configure CALCOM_API_KEY em Variáveis & Chaves (/admin/integracoes) para listar automaticamente os compromissos marcados."}
                  </td>
                </tr>
              ) : (
                bookings.map((booking) => (
                  <tr key={booking.id}>
                    <td>{formatDateTimeBr(booking.startTime)}</td>
                    <td>
                      <strong>{booking.attendeeName || "Participante"}</strong>
                    </td>
                    <td>
                      {booking.attendeeEmail || "—"}
                      {booking.attendeePhone ? (
                        <>
                          <br />
                          <small>{booking.attendeePhone}</small>
                        </>
                      ) : null}
                    </td>
                    <td>{booking.eventTitle || "Agendamento"}</td>
                    <td>
                      <span className={styles.pill}>{CAL_STATUS_LABELS[booking.calStatus] ?? booking.calStatus}</span>
                    </td>
                    <td>
                      <span className={styles.pill}>
                        {TRIAGE_STATUS_LABELS[booking.triageStatus] ?? booking.triageStatus}
                      </span>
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
