"use client";

import { Calendar, Save } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { AGENDA_HOSTS } from "@/lib/atendimento/parse";
import { saveAtendimentoAction } from "./actions";
import styles from "../cms.module.css";

const INITIAL_STATE: AdminActionState = { status: "idle", message: "" };

interface AtendimentoClientProps {
  agendaUrl: string;
  professionals: string;
}

export function AtendimentoClient({ agendaUrl, professionals }: AtendimentoClientProps) {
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
    </div>
  );
}
