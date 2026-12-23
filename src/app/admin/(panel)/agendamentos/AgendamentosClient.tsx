"use client";

import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Link2,
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UserCheck,
  Video,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { Spinner } from "@/components/ui/Spinner";
import { WhatsAppLink } from "@/components/ui/WhatsAppLink";
import {
  CAL_STATUS_LABELS,
  normalizePhoneForWhatsApp,
  PRIORITY_LABELS,
  TRIAGE_STATUS_LABELS,
} from "@/lib/calcom/normalize";
import type { AdminCalcomBookingRow, AdminCalcomSnapshot } from "@/lib/calcom/sync";
import {
  calcomRemoteAction,
  createManualDemandAction,
  deleteDemandAction,
  linkBookingCrmAction,
  publishEventTypeToAtendimentoAction,
  syncCalcomBookingsAction,
  updateDemandTriageAction,
} from "./actions";
import styles from "../cms.module.css";
import localStyles from "./agendamentos.module.css";

const INITIAL_STATE: AdminActionState = { status: "idle", message: "" };

function formatBrasiliaRange(startIso: string, endIso: string, durationMinutes: number): string {
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return startIso;
  const datePart = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(start);
  const startTime = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(start);
  const end = new Date(endIso);
  const endTime = Number.isNaN(end.getTime())
    ? ""
    : new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      }).format(end);
  return `${datePart} · ${startTime}${endTime ? `–${endTime}` : ""} (${durationMinutes} min)`;
}

function formatDateTimeShort(iso: string): string {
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

function toBrasiliaDatetimeLocal(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

function triagePillClass(status: string): string {
  if (status === "confirmada" || status === "atendida") return `${styles.pill} ${localStyles.pillDone}`;
  if (status === "cancelada" || status === "no_show") return `${styles.pill} ${localStyles.pillDanger}`;
  if (status === "em_triagem" || status === "nova") return `${styles.pill} ${localStyles.pillWarn}`;
  return styles.pill;
}

function calStatusPillClass(calStatus: string): string {
  if (calStatus === "accepted" || calStatus === "upcoming" || calStatus === "past") {
    return `${styles.pill} ${styles.pillActive}`;
  }
  if (calStatus === "cancelled" || calStatus === "rejected") {
    return `${styles.pill} ${localStyles.pillDanger}`;
  }
  if (calStatus === "pending" || calStatus === "unconfirmed" || calStatus === "awaiting_host") {
    return `${styles.pill} ${localStyles.pillWarn}`;
  }
  return styles.pill;
}

function DemandDrawer({
  booking,
  apiConfigured,
  professionalNames,
}: {
  booking: AdminCalcomBookingRow;
  apiConfigured: boolean;
  professionalNames: readonly string[];
}) {
  const [triageState, triageAction, triagePending] = useActionState(updateDemandTriageAction, INITIAL_STATE);
  const [remoteState, remoteAction, remotePending] = useActionState(calcomRemoteAction, INITIAL_STATE);
  const [crmState, crmAction, crmPending] = useActionState(linkBookingCrmAction, INITIAL_STATE);

  const [showReschedule, setShowReschedule] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [showDecline, setShowDecline] = useState(false);

  const isManual = booking.source === "manual";
  const isPendingCal =
    booking.calStatus === "pending" || booking.calStatus === "unconfirmed" || booking.calStatus === "awaiting_host";
  const isClosedCal = booking.calStatus === "cancelled" || booking.calStatus === "rejected";
  const responseEntries = Object.entries(booking.responses);

  return (
    <div className={localStyles.drawer}>
      <div className={localStyles.drawerGrid}>
        <section className={localStyles.subPanel} aria-label="Triagem e administração interna">
          <h4 className={localStyles.subPanelTitle}>Administração & Triagem Interna</h4>

          <form action={triageAction} className={styles.form} style={{ borderTop: 0, paddingTop: 0 }}>
            <input type="hidden" name="id" value={booking.id} />
            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Status da demanda</span>
                <select className={styles.select} name="triageStatus" defaultValue={booking.triageStatus}>
                  {Object.entries(TRIAGE_STATUS_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Prioridade</span>
                <select className={styles.select} name="priority" defaultValue={booking.priority}>
                  {Object.entries(PRIORITY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className={`${styles.field} ${styles.fieldFull}`}>
                <span className={styles.label}>Profissional responsável</span>
                <input
                  className={styles.input}
                  name="assignedTo"
                  list={`pros-${booking.id}`}
                  defaultValue={booking.assignedTo}
                  placeholder="Ex.: Maria Salete Brocca Denoni"
                />
                <datalist id={`pros-${booking.id}`}>
                  {professionalNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>

              <label className={`${styles.field} ${styles.fieldFull}`}>
                <span className={styles.label}>Observações internas</span>
                <textarea
                  className={styles.textarea}
                  name="internalNotes"
                  defaultValue={booking.internalNotes}
                  placeholder="Anote detalhes de atendimento, retorno, triagem ou encaminhamento..."
                />
              </label>
            </div>

            {triageState.status !== "idle" ? (
              <p
                role="status"
                className={`${styles.feedback} ${triageState.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
              >
                {triageState.message}
              </p>
            ) : null}

            <div className={styles.formActions}>
              <button type="submit" className={styles.primaryBtn} disabled={triagePending}>
                {triagePending ? <Spinner size={15} /> : <Save size={15} aria-hidden="true" />}
                <span>{triagePending ? "Salvando..." : "Salvar triagem"}</span>
              </button>
            </div>
          </form>
        </section>

        <div className={styles.stack} style={{ gap: 14 }}>
          <section className={localStyles.subPanel} aria-label="Ações remotas no Cal.com e CRM">
            <h4 className={localStyles.subPanelTitle}>Ações no Cal.com & Integrações</h4>

            {!isManual ? (
              <>
                {!apiConfigured ? (
                  <p className={styles.hint}>
                    Configure <code>CALCOM_API_KEY</code> em{" "}
                    <Link href="/admin/integracoes">Variáveis &amp; Chaves</Link> para confirmar, remarcar ou cancelar
                    diretamente no Cal.com.
                  </p>
                ) : null}

                <div className={localStyles.remoteRow}>
                  {isPendingCal ? (
                    <>
                      <form action={remoteAction}>
                        <input type="hidden" name="id" value={booking.id} />
                        <input type="hidden" name="bookingUid" value={booking.bookingUid} />
                        <input type="hidden" name="intent" value="confirm" />
                        <button type="submit" className={styles.miniBtn} disabled={remotePending || !apiConfigured}>
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>Confirmar no Cal.com</span>
                        </button>
                      </form>

                      <button
                        type="button"
                        className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
                        disabled={!apiConfigured}
                        onClick={() => {
                          setShowDecline((v) => !v);
                          setShowCancel(false);
                          setShowReschedule(false);
                        }}
                      >
                        <XCircle size={14} aria-hidden="true" />
                        <span>Recusar</span>
                      </button>
                    </>
                  ) : null}

                  {!isClosedCal ? (
                    <>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        disabled={!apiConfigured}
                        onClick={() => {
                          setShowReschedule((v) => !v);
                          setShowCancel(false);
                          setShowDecline(false);
                        }}
                      >
                        <CalendarClock size={14} aria-hidden="true" />
                        <span>Remarcar no Cal.com</span>
                      </button>

                      <button
                        type="button"
                        className={`${styles.miniBtn} ${styles.miniBtnDanger}`}
                        disabled={!apiConfigured}
                        onClick={() => {
                          setShowCancel((v) => !v);
                          setShowReschedule(false);
                          setShowDecline(false);
                        }}
                      >
                        <XCircle size={14} aria-hidden="true" />
                        <span>Cancelar no Cal.com</span>
                      </button>
                    </>
                  ) : null}
                </div>

                {showReschedule ? (
                  <form action={remoteAction} className={localStyles.remoteBox}>
                    <input type="hidden" name="id" value={booking.id} />
                    <input type="hidden" name="bookingUid" value={booking.bookingUid} />
                    <input type="hidden" name="intent" value="reschedule" />
                    <label className={styles.field}>
                      <span className={styles.label}>Nova data e horário (Brasília)</span>
                      <input
                        className={styles.input}
                        type="datetime-local"
                        name="newStart"
                        defaultValue={toBrasiliaDatetimeLocal(booking.startTime)}
                        required
                      />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.label}>Motivo da remarcação (opcional)</span>
                      <input className={styles.input} name="reason" placeholder="Ex.: Ajuste de agenda clínica" />
                    </label>
                    <div className={localStyles.remoteRow}>
                      <button type="submit" className={styles.primaryBtn} disabled={remotePending}>
                        {remotePending ? <Spinner size={14} /> : <CalendarClock size={14} aria-hidden="true" />}
                        <span>Confirmar remarcação</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {showCancel ? (
                  <form action={remoteAction} className={localStyles.remoteBox}>
                    <input type="hidden" name="id" value={booking.id} />
                    <input type="hidden" name="bookingUid" value={booking.bookingUid} />
                    <input type="hidden" name="intent" value="cancel" />
                    <label className={styles.field}>
                      <span className={styles.label}>Motivo do cancelamento *</span>
                      <input
                        className={styles.input}
                        name="reason"
                        required
                        placeholder="Informe o motivo enviado ao participante"
                      />
                    </label>
                    <div className={localStyles.remoteRow}>
                      <button type="submit" className={styles.dangerBtn} disabled={remotePending}>
                        <span>Confirmar cancelamento no Cal.com</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {showDecline ? (
                  <form action={remoteAction} className={localStyles.remoteBox}>
                    <input type="hidden" name="id" value={booking.id} />
                    <input type="hidden" name="bookingUid" value={booking.bookingUid} />
                    <input type="hidden" name="intent" value="decline" />
                    <label className={styles.field}>
                      <span className={styles.label}>Motivo da recusa *</span>
                      <input
                        className={styles.input}
                        name="reason"
                        required
                        placeholder="Ex.: Horário indisponível no momento"
                      />
                    </label>
                    <div className={localStyles.remoteRow}>
                      <button type="submit" className={styles.dangerBtn} disabled={remotePending}>
                        <span>Confirmar recusa no Cal.com</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {remoteState.status !== "idle" ? (
                  <p
                    role="status"
                    className={`${styles.feedback} ${remoteState.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
                  >
                    {remoteState.message}
                  </p>
                ) : null}
              </>
            ) : (
              <p className={styles.hint}>Registro manual interno (não vinculado a um evento remoto no Cal.com).</p>
            )}

            <div className={localStyles.remoteRow}>
              {booking.leadId ? (
                <Link href="/admin/crm" className={styles.miniBtn}>
                  <UserCheck size={14} aria-hidden="true" />
                  <span>Vinculado ao CRM · Abrir</span>
                </Link>
              ) : (
                <form action={crmAction}>
                  <input type="hidden" name="id" value={booking.id} />
                  <button type="submit" className={styles.miniBtn} disabled={crmPending}>
                    <UserCheck size={14} aria-hidden="true" />
                    <span>{crmPending ? "Enviando..." : "Enviar / Vincular ao CRM"}</span>
                  </button>
                </form>
              )}

              <form action={deleteDemandAction}>
                <input type="hidden" name="id" value={booking.id} />
                <button type="submit" className={`${styles.miniBtn} ${styles.miniBtnDanger}`}>
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Remover registro</span>
                </button>
              </form>
            </div>

            {crmState.status !== "idle" ? (
              <p
                role="status"
                className={`${styles.feedback} ${crmState.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
              >
                {crmState.message}
              </p>
            ) : null}
          </section>

          <section className={localStyles.subPanel} aria-label="Respostas do formulário Cal.com">
            <h4 className={localStyles.subPanelTitle}>Detalhes & Respostas do Formulário</h4>
            {responseEntries.length > 0 ? (
              <ul className={localStyles.responsesList}>
                {responseEntries.map(([key, val]) => (
                  <li key={key} className={localStyles.responseItem}>
                    <span className={localStyles.responseKey}>{key}</span>
                    <span>{val}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.hint}>Sem campos adicionais preenchidos neste agendamento.</p>
            )}
            {booking.cancellationReason ? (
              <p className={styles.hint}>
                <strong>Motivo de cancelamento/recusa:</strong> {booking.cancellationReason}
              </p>
            ) : null}
            <p className={styles.hint}>
              UID: <code>{booking.bookingUid}</code> · Última sincronização: {formatDateTimeShort(booking.lastSyncedAt)}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function AgendamentosClient({ snapshot }: { snapshot: AdminCalcomSnapshot }) {
  const [tab, setTab] = useState<"demands" | "events" | "webhooks">("demands");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [query, setQuery] = useState("");
  const [triageFilter, setTriageFilter] = useState("all");
  const [windowFilter, setWindowFilter] = useState("all");
  const [calStatusFilter, setCalStatusFilter] = useState("all");
  const [showNew, setShowNew] = useState(false);
  const [openId, setOpenId] = useState<string | null>(snapshot.bookings[0]?.id ?? null);

  const [syncState, syncAction, syncPending] = useActionState(syncCalcomBookingsAction, INITIAL_STATE);
  const [createState, createAction, createPending] = useActionState(createManualDemandAction, INITIAL_STATE);
  const [publishState, publishAction, publishPending] = useActionState(publishEventTypeToAtendimentoAction, INITIAL_STATE);

  const professionalNames = useMemo(() => {
    const names = new Set<string>(["Maria Salete Brocca Denoni"]);
    for (const pro of snapshot.professionals) {
      if (pro.name.trim()) names.add(pro.name.trim());
    }
    return Array.from(names);
  }, [snapshot.professionals]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    const next7d = now + 7 * 24 * 60 * 60 * 1000;
    const todayKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    return snapshot.bookings.filter((b) => {
      if (triageFilter !== "all" && b.triageStatus !== triageFilter) return false;
      if (calStatusFilter !== "all" && b.calStatus !== calStatusFilter) return false;

      const startMs = new Date(b.startTime).getTime();
      if (windowFilter === "today") {
        const dayKey = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(b.startTime));
        if (dayKey !== todayKey) return false;
      } else if (windowFilter === "next7") {
        if (Number.isNaN(startMs) || startMs < now || startMs > next7d) return false;
      } else if (windowFilter === "upcoming") {
        if (Number.isNaN(startMs) || startMs < now) return false;
      } else if (windowFilter === "past") {
        if (Number.isNaN(startMs) || startMs >= now) return false;
      }

      if (!q) return true;
      const responsesMatch = Object.values(b.responses).some((v) => v.toLowerCase().includes(q));
      return (
        b.attendeeName.toLowerCase().includes(q) ||
        b.attendeeEmail.toLowerCase().includes(q) ||
        b.attendeePhone.toLowerCase().includes(q) ||
        b.eventTitle.toLowerCase().includes(q) ||
        b.assignedTo.toLowerCase().includes(q) ||
        b.internalNotes.toLowerCase().includes(q) ||
        b.bookingUid.toLowerCase().includes(q) ||
        responsesMatch
      );
    });
  }, [snapshot.bookings, query, triageFilter, windowFilter, calStatusFilter]);

  return (
    <div className={styles.stack}>
      <header className={styles.headerCard}>
        <div className={localStyles.headerTop}>
          <div>
            <h1 className={styles.title}>Agenda &amp; Demandas (Cal.com)</h1>
            <p className={styles.subtitle}>
              Visualize agendamentos sincronizados da sua agenda Cal.com, faça triagem clínica, atribua responsáveis,
              remarque ou cancele horários pela API v2 e envie pacientes diretamente ao CRM.
            </p>
          </div>
          <div className={localStyles.headerActions}>
            <form action={syncAction}>
              <button type="submit" className={styles.primaryBtn} disabled={syncPending || !snapshot.apiConfigured}>
                {syncPending ? <Spinner size={15} /> : <RefreshCw size={15} aria-hidden="true" />}
                <span>{syncPending ? "Sincronizando..." : "Sincronizar Cal.com"}</span>
              </button>
            </form>
            <button type="button" className={styles.secondaryBtn} onClick={() => setShowNew((v) => !v)}>
              <Plus size={15} aria-hidden="true" />
              <span>{showNew ? "Fechar formulário" : "Nova demanda manual"}</span>
            </button>
            <Link href="/admin/integracoes" className={styles.secondaryBtn}>
              <KeyRound size={15} aria-hidden="true" />
              <span>Chaves Cal.com</span>
            </Link>
            <Link href="/admin/atendimento" className={styles.secondaryBtn}>
              <Link2 size={15} aria-hidden="true" />
              <span>Página /atendimento</span>
            </Link>
          </div>
        </div>

        <div className={styles.badgeRow}>
          <span className={`${styles.pill} ${snapshot.apiConfigured ? styles.pillActive : localStyles.pillWarn}`}>
            API Cal.com: {snapshot.apiConfigured ? "Ativa" : "CALCOM_API_KEY pendente"}
          </span>
          <span className={`${styles.pill} ${snapshot.webhookConfigured ? styles.pillActive : ""}`}>
            Webhook: {snapshot.webhookConfigured ? "Ativo (/api/calcom/webhook)" : "Opcional pendente"}
          </span>
          <span className={`${styles.pill} ${snapshot.publicAgendaUrl ? styles.pillActive : ""}`}>
            Agenda pública: {snapshot.publicAgendaUrl ? "Publicada em /atendimento" : "Não vinculada"}
          </span>
        </div>

        {syncState.status !== "idle" ? (
          <p
            role="status"
            className={`${styles.feedback} ${syncState.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
          >
            {syncState.message}
          </p>
        ) : null}

        {snapshot.syncError ? (
          <p role="status" className={`${styles.feedback} ${styles.feedbackErr}`}>
            Aviso ao consultar a API do Cal.com: {snapshot.syncError}
          </p>
        ) : null}
      </header>

      <section aria-label="Indicadores da agenda" className={styles.kpiStrip}>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Total registrado</span>
          <p className={styles.kpiBoxValue}>{snapshot.counts.total}</p>
          <span className={styles.kpiBoxHint}>Cal.com + demandas manuais</span>
        </article>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Próximos horários</span>
          <p className={styles.kpiBoxValue}>{snapshot.counts.upcoming}</p>
          <span className={styles.kpiBoxHint}>Agendados a partir de agora</span>
        </article>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Em triagem / novos</span>
          <p className={styles.kpiBoxValue}>{snapshot.counts.pendingTriage}</p>
          <span className={styles.kpiBoxHint}>Aguardando confirmação ou revisão</span>
        </article>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Atendidos</span>
          <p className={styles.kpiBoxValue}>{snapshot.counts.completed}</p>
          <span className={styles.kpiBoxHint}>Demandas concluídas</span>
        </article>
        <article className={styles.kpiBox}>
          <span className={styles.kpiBoxLabel}>Cancelados / No-show</span>
          <p className={styles.kpiBoxValue}>{snapshot.counts.cancelled}</p>
          <span className={styles.kpiBoxHint}>Cancelamentos e faltas</span>
        </article>
      </section>

      {showNew ? (
        <section className={styles.panel} aria-labelledby="nova-demanda-titulo">
          <div className={styles.panelHead}>
            <h2 id="nova-demanda-titulo" className={styles.panelTitle}>
              Registrar demanda manual na agenda
            </h2>
          </div>
          <form action={createAction} className={styles.form} style={{ borderTop: 0, paddingTop: 0 }}>
            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Nome do solicitante / paciente *</span>
                <input className={styles.input} name="attendeeName" required />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Tipo / Assunto</span>
                <input
                  className={styles.input}
                  name="eventTitle"
                  defaultValue="Avaliação Fonoaudiológica"
                  placeholder="Ex.: Avaliação Fonoaudiológica"
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>E-mail</span>
                <input className={styles.input} type="email" name="attendeeEmail" />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Telefone / WhatsApp</span>
                <input className={styles.input} name="attendeePhone" placeholder="(48) 99999-9999" />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Data e horário (Brasília)</span>
                <input className={styles.input} type="datetime-local" name="startTime" />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Duração (minutos)</span>
                <input className={styles.input} type="number" name="durationMinutes" defaultValue={50} min={10} max={480} />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Prioridade</span>
                <select className={styles.select} name="priority" defaultValue="normal">
                  {Object.entries(PRIORITY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Profissional responsável</span>
                <input
                  className={styles.input}
                  name="assignedTo"
                  list="pros-manual"
                  defaultValue={professionalNames[0] ?? ""}
                />
                <datalist id="pros-manual">
                  {professionalNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </label>
              <label className={`${styles.field} ${styles.fieldFull}`}>
                <span className={styles.label}>Observações iniciais</span>
                <textarea className={styles.textarea} name="internalNotes" />
              </label>
              <label className={`${styles.checkboxRow} ${styles.fieldFull}`}>
                <input type="checkbox" name="alsoCreateLead" defaultChecked />
                <span>Criar / vincular automaticamente este contato no CRM (/admin/crm)</span>
              </label>
            </div>

            {createState.status !== "idle" ? (
              <p
                role="status"
                className={`${styles.feedback} ${createState.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
              >
                {createState.message}
              </p>
            ) : null}

            <div className={styles.formActions}>
              <button type="submit" className={styles.primaryBtn} disabled={createPending}>
                {createPending ? <Spinner size={15} /> : <Save size={15} aria-hidden="true" />}
                <span>{createPending ? "Salvando..." : "Salvar demanda"}</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <div className={styles.tabs} role="tablist" aria-label="Visões da agenda Cal.com">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "demands"}
          className={styles.tabBtn}
          onClick={() => setTab("demands")}
        >
          <Calendar size={15} aria-hidden="true" />
          <span>Demandas ({snapshot.bookings.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "events"}
          className={styles.tabBtn}
          onClick={() => setTab("events")}
        >
          <CalendarClock size={15} aria-hidden="true" />
          <span>Tipos de Evento ({snapshot.eventTypes.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "webhooks"}
          className={styles.tabBtn}
          onClick={() => setTab("webhooks")}
        >
          <RefreshCw size={15} aria-hidden="true" />
          <span>Logs de Webhooks ({snapshot.webhookEvents.length})</span>
        </button>
      </div>

      {tab === "demands" ? (
        <section className={styles.panel} aria-label="Tabela de compromissos e demandas">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Compromissos marcados ({filtered.length})</h2>
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.miniBtn}
                onClick={() => setViewMode((m) => (m === "table" ? "cards" : "table"))}
              >
                <span>{viewMode === "table" ? "Visualizar em cartões" : "Visualizar em tabela"}</span>
              </button>
            </div>
          </div>

          <div className={styles.toolbar}>
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Buscar por paciente, e-mail, telefone, tipo ou observação..."
              aria-label="Buscar agendamento ou demanda"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className={styles.filterSelect}
              aria-label="Filtrar período"
              value={windowFilter}
              onChange={(e) => setWindowFilter(e.target.value)}
            >
              <option value="all">Todos os períodos</option>
              <option value="today">Hoje</option>
              <option value="next7">Próximos 7 dias</option>
              <option value="upcoming">Futuros</option>
              <option value="past">Passados</option>
            </select>
            <select
              className={styles.filterSelect}
              aria-label="Filtrar status interno"
              value={triageFilter}
              onChange={(e) => setTriageFilter(e.target.value)}
            >
              <option value="all">Toda triagem</option>
              {Object.entries(TRIAGE_STATUS_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
            <select
              className={styles.filterSelect}
              aria-label="Filtrar status Cal.com"
              value={calStatusFilter}
              onChange={(e) => setCalStatusFilter(e.target.value)}
            >
              <option value="all">Todos os status Cal.com</option>
              <option value="accepted">Confirmado</option>
              <option value="pending">Aguardando aprovação</option>
              <option value="cancelled">Cancelado</option>
              <option value="rejected">Recusado</option>
            </select>
          </div>

          {viewMode === "table" ? (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Data / Horário</th>
                      <th>Paciente / Solicitante</th>
                      <th>Contato</th>
                      <th>Compromisso</th>
                      <th>Status Cal.com</th>
                      <th>Triagem</th>
                      <th>Responsável</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={8}>
                          {snapshot.mode === "demo"
                            ? "Modo demonstração: conecte o Supabase e cadastre CALCOM_API_KEY em Variáveis & Chaves para listar seus compromissos do Cal.com."
                            : !snapshot.apiConfigured && snapshot.bookings.length === 0
                              ? "Nenhum compromisso encontrado. Cadastre CALCOM_API_KEY em Variáveis & Chaves (/admin/integracoes) para sincronizar o Cal.com ou registre uma demanda manual acima."
                              : "Nenhum compromisso encontrado para os filtros selecionados."}
                        </td>
                      </tr>
                    ) : (
                      filtered.map((booking) => {
                        const waUrl = booking.attendeePhone ? normalizePhoneForWhatsApp(booking.attendeePhone) : null;
                        const safeMeetingUrl = booking.meetingUrl.startsWith("https://") ? booking.meetingUrl : null;
                        const isSelected = openId === booking.id;

                        return (
                          <tr key={booking.id} className={isSelected ? localStyles.rowSelected : undefined}>
                            <td>
                              <span className={localStyles.cellPrimary}>{formatDateTimeShort(booking.startTime)}</span>
                              <span className={localStyles.cellSub}>{booking.durationMinutes} min</span>
                            </td>
                            <td>
                              <span className={localStyles.cellPrimary}>{booking.attendeeName || "Participante"}</span>
                              {booking.priority !== "normal" ? (
                                <span
                                  className={`${styles.pill} ${booking.priority === "urgente" ? localStyles.pillUrgent : localStyles.pillWarn}`}
                                >
                                  {PRIORITY_LABELS[booking.priority] ?? booking.priority}
                                </span>
                              ) : null}
                            </td>
                            <td>
                              <span>{booking.attendeeEmail || "—"}</span>
                              <span className={localStyles.cellSub}>{booking.attendeePhone || "—"}</span>
                            </td>
                            <td>
                              <span className={localStyles.cellPrimary}>{booking.eventTitle || "Agendamento"}</span>
                              <span className={localStyles.cellSub}>
                                {booking.source === "manual" ? "Manual" : "Cal.com"}
                                {booking.leadId ? " · CRM" : ""}
                              </span>
                            </td>
                            <td>
                              <span className={calStatusPillClass(booking.calStatus)}>
                                {CAL_STATUS_LABELS[booking.calStatus] ?? booking.calStatus}
                              </span>
                            </td>
                            <td>
                              <span className={triagePillClass(booking.triageStatus)}>
                                {TRIAGE_STATUS_LABELS[booking.triageStatus] ?? booking.triageStatus}
                              </span>
                            </td>
                            <td>{booking.assignedTo || "—"}</td>
                            <td>
                              <div className={styles.actionRow}>
                                {safeMeetingUrl ? (
                                  <a
                                    href={safeMeetingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.miniBtn}
                                  >
                                    <Video size={13} aria-hidden="true" />
                                    <span>Sala</span>
                                  </a>
                                ) : null}
                                {waUrl ? (
                                  <WhatsAppLink
                                    href={waUrl}
                                    message={`Olá, ${booking.attendeeName}! Sobre seu agendamento (${booking.eventTitle}) com Salete Brocca:`}
                                    className={styles.miniBtn}
                                  >
                                    <MessageCircle size={13} aria-hidden="true" />
                                    <span>WhatsApp</span>
                                  </WhatsAppLink>
                                ) : null}
                                <button
                                  type="button"
                                  className={styles.miniBtn}
                                  aria-expanded={isSelected}
                                  onClick={() => setOpenId((cur) => (cur === booking.id ? null : booking.id))}
                                >
                                  {isSelected ? "Fechar" : "Administrar"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {(() => {
                const selectedBooking = filtered.find((b) => b.id === openId);
                if (!selectedBooking) return null;
                return (
                  <div className={localStyles.selectedCard} aria-label="Painel do compromisso selecionado">
                    <div className={styles.panelHead}>
                      <div>
                        <h3 className={styles.itemTitle}>
                          Administrar: {selectedBooking.attendeeName || "Participante"} · {selectedBooking.eventTitle}
                        </h3>
                        <p className={styles.hint}>
                          {formatBrasiliaRange(
                            selectedBooking.startTime,
                            selectedBooking.endTime,
                            selectedBooking.durationMinutes,
                          )}
                        </p>
                      </div>
                      <button type="button" className={styles.miniBtn} onClick={() => setOpenId(null)}>
                        Fechar detalhes
                      </button>
                    </div>
                    <DemandDrawer
                      booking={selectedBooking}
                      apiConfigured={snapshot.apiConfigured}
                      professionalNames={professionalNames}
                    />
                  </div>
                );
              })()}
            </>
          ) : filtered.length === 0 ? (
            <p className={styles.itemDesc}>
              {snapshot.mode === "demo"
                ? "Modo demonstração: conecte o Supabase e cadastre CALCOM_API_KEY em Variáveis & Chaves para visualizar seus agendamentos reais do Cal.com."
                : !snapshot.apiConfigured && snapshot.bookings.length === 0
                  ? "Nenhum agendamento ainda. Cadastre CALCOM_API_KEY em Variáveis & Chaves para sincronizar automaticamente ou configure o webhook /api/calcom/webhook no Cal.com."
                  : "Nenhuma demanda encontrada para os filtros selecionados."}
            </p>
          ) : (
            <div className={styles.itemList}>
              {filtered.map((booking) => {
                const waUrl = booking.attendeePhone ? normalizePhoneForWhatsApp(booking.attendeePhone) : null;
                const safeMeetingUrl = booking.meetingUrl.startsWith("https://") ? booking.meetingUrl : null;
                const isExpanded = openId === booking.id;

                return (
                  <article key={booking.id} className={localStyles.demandCard}>
                    <div className={localStyles.demandCardTop}>
                      <div className={localStyles.demandInfo}>
                        <span className={localStyles.dateTag}>
                          <CalendarClock size={14} aria-hidden="true" />
                          <span>{formatBrasiliaRange(booking.startTime, booking.endTime, booking.durationMinutes)}</span>
                        </span>
                        <h3 className={styles.itemTitle}>
                          {booking.attendeeName || "Participante"} · {booking.eventTitle || "Agendamento"}
                        </h3>
                        <p className={localStyles.contactMeta}>
                          {booking.attendeeEmail || "Sem e-mail"}
                          {booking.attendeePhone ? ` · ${booking.attendeePhone}` : ""}
                          {booking.assignedTo ? ` · Resp.: ${booking.assignedTo}` : ""}
                        </p>
                        <div className={styles.badgeRow}>
                          <span className={calStatusPillClass(booking.calStatus)}>
                            Cal.com: {CAL_STATUS_LABELS[booking.calStatus] ?? booking.calStatus}
                          </span>
                          <span className={triagePillClass(booking.triageStatus)}>
                            {TRIAGE_STATUS_LABELS[booking.triageStatus] ?? booking.triageStatus}
                          </span>
                          {booking.priority !== "normal" ? (
                            <span
                              className={`${styles.pill} ${booking.priority === "urgente" ? localStyles.pillUrgent : localStyles.pillWarn}`}
                            >
                              Prioridade {PRIORITY_LABELS[booking.priority] ?? booking.priority}
                            </span>
                          ) : null}
                          <span className={styles.pill}>
                            {booking.source === "manual" ? "Manual" : "Cal.com"}
                          </span>
                          {booking.leadId ? (
                            <span className={`${styles.pill} ${localStyles.pillDone}`}>CRM</span>
                          ) : null}
                        </div>
                      </div>

                      <div className={styles.actionRow}>
                        {safeMeetingUrl ? (
                          <a
                            href={safeMeetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.miniBtn}
                          >
                            <Video size={13} aria-hidden="true" />
                            <span>Sala de vídeo</span>
                          </a>
                        ) : null}
                        {waUrl ? (
                          <WhatsAppLink
                            href={waUrl}
                            message={`Olá, ${booking.attendeeName}! Sobre seu agendamento (${booking.eventTitle}) com Salete Brocca:`}
                            className={styles.miniBtn}
                          >
                            <MessageCircle size={13} aria-hidden="true" />
                            <span>WhatsApp</span>
                          </WhatsAppLink>
                        ) : null}
                        <button
                          type="button"
                          className={styles.miniBtn}
                          aria-expanded={isExpanded}
                          onClick={() => setOpenId((cur) => (cur === booking.id ? null : booking.id))}
                        >
                          {isExpanded ? "Ocultar detalhes" : "Administrar demanda"}
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <DemandDrawer
                        booking={booking}
                        apiConfigured={snapshot.apiConfigured}
                        professionalNames={professionalNames}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {tab === "events" ? (
        <section className={styles.panel} aria-label="Tipos de evento e configuração Cal.com">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Tipos de Evento no Cal.com</h2>
            {snapshot.publicAgendaUrl ? (
              <a
                href={snapshot.publicAgendaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.secondaryBtn}
              >
                <span>Abrir agenda atual</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : null}
          </div>

          {publishState.status !== "idle" ? (
            <p
              role="status"
              className={`${styles.feedback} ${publishState.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}
            >
              {publishState.message}
            </p>
          ) : null}

          {snapshot.eventTypes.length === 0 ? (
            <p className={styles.itemDesc}>
              {snapshot.apiConfigured
                ? "Nenhum tipo de evento retornado pela API v2 do Cal.com."
                : "Cadastre CALCOM_API_KEY em Variáveis & Chaves (/admin/integracoes) para listar os tipos de evento configurados na sua conta Cal.com."}
            </p>
          ) : (
            <div className={styles.itemList}>
              {snapshot.eventTypes.map((ev) => (
                <article key={ev.id} className={styles.itemCard}>
                  <div className={styles.panelHead}>
                    <div>
                      <h3 className={styles.itemTitle}>
                        {ev.title} ({ev.lengthInMinutes} min)
                      </h3>
                      <p className={styles.hint}>
                        Slug: <code>{ev.slug}</code> · ID: <code>{ev.id}</code>
                        {ev.hidden ? " · Oculto no perfil público" : ""}
                      </p>
                      {ev.description ? <p className={styles.itemDesc}>{ev.description}</p> : null}
                    </div>
                    <div className={styles.actionRow}>
                      {ev.bookingUrl ? (
                        <>
                          <a
                            href={ev.bookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.miniBtn}
                          >
                            <ExternalLink size={13} aria-hidden="true" />
                            <span>Abrir no Cal.com</span>
                          </a>
                          <form action={publishAction}>
                            <input type="hidden" name="bookingUrl" value={ev.bookingUrl} />
                            <button type="submit" className={styles.miniBtn} disabled={publishPending}>
                              <Link2 size={13} aria-hidden="true" />
                              <span>Publicar em /atendimento</span>
                            </button>
                          </form>
                        </>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className={styles.itemCard}>
            <h3 className={styles.itemTitle}>Como conectar o Webhook em tempo real no Cal.com</h3>
            <ol className={localStyles.guideList}>
              <li>
                Acesse <strong>Variáveis &amp; Chaves</strong> (<code>/admin/integracoes</code>), preencha{" "}
                <code>CALCOM_API_KEY</code> e gere ou cole seu <code>CALCOM_WEBHOOK_SECRET</code>.
              </li>
              <li>
                No painel do Cal.com, vá em <strong>Settings → Developer → Webhooks → + New Webhook</strong>.
              </li>
              <li>
                Em <strong>Subscriber URL</strong>, informe{" "}
                <code>https://saletebrocca.com/api/calcom/webhook</code> e cole o mesmo valor de{" "}
                <code>CALCOM_WEBHOOK_SECRET</code> no campo <strong>Secret</strong>.
              </li>
              <li>
                Marque os gatilhos: <code>BOOKING_CREATED</code>, <code>BOOKING_REQUESTED</code>,{" "}
                <code>BOOKING_RESCHEDULED</code>, <code>BOOKING_CANCELLED</code>, <code>BOOKING_REJECTED</code> e{" "}
                <code>MEETING_ENDED</code>.
              </li>
            </ol>
          </div>
        </section>
      ) : null}

      {tab === "webhooks" ? (
        <section className={styles.panel} aria-label="Logs de Webhooks do Cal.com">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Logs de Webhooks Recebidos</h2>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Recebido em</th>
                  <th>Evento</th>
                  <th>Booking UID</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.webhookEvents.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      Nenhum webhook recebido em <code>calcom_webhook_events</code> até o momento.
                    </td>
                  </tr>
                ) : (
                  snapshot.webhookEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td>{formatDateTimeShort(ev.receivedAt)}</td>
                      <td>
                        <code>{ev.triggerEvent}</code>
                      </td>
                      <td>
                        <code>{ev.bookingUid || "—"}</code>
                      </td>
                      <td>
                        {ev.error ? (
                          <span className={`${styles.pill} ${localStyles.pillDanger}`}>{ev.error}</span>
                        ) : (
                          <span className={`${styles.pill} ${localStyles.pillDone}`}>Processado</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
