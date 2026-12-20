"use client";

import { Save } from "lucide-react";
import { useActionState } from "react";
import type { AdminActionState } from "@/app/admin/(panel)/hero/actions";
import { saveMarketingChecklistAction } from "./actions";
import styles from "../cms.module.css";

const INITIAL_STATE: AdminActionState = { status: "idle", message: "" };

// Deve ser igual a TRACK.metaPixel em public/lp/dificuldades-na-aprendizagem/index.html.
const META_PIXEL_ID = "2576723396490639";

export interface ManualChecks {
  pixelCreated: boolean;
  autoEventsDisabled: boolean;
  advancedMatchingDisabled: boolean;
  capiTokenInKiwify: boolean;
  domainVerified: boolean;
}

interface MarketingProps {
  environment: string;
  manualChecks: ManualChecks;
}

const CONFIG_ROWS: { item: string; status: string; where: string }[] = [
  {
    item: `Meta Pixel ${META_PIXEL_ID}`,
    status: "Ativo só na página do curso, depois que o visitante aceita os cookies de marketing",
    where: "/lp/dificuldades-na-aprendizagem/ (arquivo HTML estático), só em saletebrocca.com",
  },
  {
    item: "Resto do site e área administrativa",
    status: "Nenhuma tag de rastreamento é carregada",
    where: "Site e painel",
  },
  {
    item: "Eventos da página: PageView, ViewContent e Contact",
    status:
      "ViewContent do curso Dificuldades na Aprendizagem (R$ 598). Contact no clique do WhatsApp. Eventos automáticos da Meta desligados no código da página",
    where: "Página do curso",
  },
  {
    item: "InitiateCheckout e Purchase",
    status: "Disparados pela Kiwify, não pelo site. Purchase só depois da aprovação do pagamento",
    where: "Checkout da Kiwify (pay.kiwify.com.br), integração nativa de Pixel",
  },
  {
    item: "API de Conversões da Meta (CAPI)",
    status: "O token fica na Kiwify, não no site",
    where: "Dashboard da Kiwify, configurações de Facebook Pixel do produto",
  },
  {
    item: "Parâmetros de campanha",
    status:
      "Os utm_* passam da URL de chegada para o link do checkout. Os IDs de clique (fbclid, gclid) só com consentimento de marketing",
    where: "Relatório de vendas da Kiwify mostra os utm_*",
  },
  {
    item: "Google Tag Manager, Google Analytics 4 e Google Ads",
    status: "Ainda não instalados (próxima fase do plano de rastreamento)",
    where: "—",
  },
];

const MANUAL_ITEMS: { name: keyof ManualChecks; label: string }[] = [
  { name: "pixelCreated", label: `Pixel ${META_PIXEL_ID} criado na Meta` },
  { name: "autoEventsDisabled", label: "Eventos automáticos desativados na Meta" },
  {
    name: "advancedMatchingDisabled",
    label: "Correspondência avançada automática desligada no Gerenciador de Eventos",
  },
  { name: "capiTokenInKiwify", label: "Token da API de Conversões colado no Dashboard da Kiwify" },
  { name: "domainVerified", label: "Domínio saletebrocca.com verificado na Meta" },
];

export function MarketingClient({ environment, manualChecks }: MarketingProps) {
  const [state, action, pending] = useActionState(saveMarketingChecklistAction, INITIAL_STATE);

  return (
    <div className={styles.stack}>
      <header className={styles.headerCard}>
        <h1 className={styles.title}>Marketing / Analytics</h1>
        <p className={styles.subtitle}>
          O rastreamento roda na página do curso e no checkout da Kiwify. Esta área administrativa não carrega nenhuma
          tag, então ela não serve para testar o Pixel.
        </p>
        <div className={styles.badgeRow}>
          <span className={styles.pill}>Ambiente atual: {environment}</span>
        </div>
      </header>

      <section className={styles.panel} aria-labelledby="config-atual">
        <div className={styles.panelHead}>
          <h2 id="config-atual" className={styles.panelTitle}>
            Configuração atual
          </h2>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Item</th>
                <th>Situação</th>
                <th>Onde fica</th>
              </tr>
            </thead>
            <tbody>
              {CONFIG_ROWS.map((row) => (
                <tr key={row.item}>
                  <td>{row.item}</td>
                  <td>{row.status}</td>
                  <td>{row.where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="como-testar">
        <div className={styles.panelHead}>
          <h2 id="como-testar" className={styles.panelTitle}>
            Como testar
          </h2>
        </div>
        <ol>
          <li>
            Abra{" "}
            <a href="https://saletebrocca.com/lp/dificuldades-na-aprendizagem/" target="_blank" rel="noopener noreferrer">
              saletebrocca.com/lp/dificuldades-na-aprendizagem/
            </a>{" "}
            em uma janela privada e aceite os cookies.
          </li>
          <li>
            No{" "}
            <a href="https://business.facebook.com/events_manager2" target="_blank" rel="noopener noreferrer">
              Gerenciador de Eventos da Meta
            </a>
            , abra &quot;Testar eventos&quot;, ou use a extensão Meta Pixel Helper no navegador. Confira se PageView e
            ViewContent chegam.
          </li>
          <li>Clique em um botão de compra. Quando o checkout da Kiwify abrir, confira se InitiateCheckout chega.</li>
          <li>Em outra janela privada, recuse os cookies e confirme que nenhum evento chega.</li>
        </ol>
      </section>

      <section className={styles.panel} aria-labelledby="controles-manuais">
        <div className={styles.panelHead}>
          <h2 id="controles-manuais" className={styles.panelTitle}>
            Controles manuais
          </h2>
        </div>
        <form action={action} className={styles.itemCard}>
          {MANUAL_ITEMS.map(({ name, label }) => (
            <label key={name} className={styles.checkboxRow}>
              <input type="checkbox" name={name} defaultChecked={manualChecks[name]} />
              <span>{label}</span>
            </label>
          ))}
          {state.status !== "idle" ? (
            <p role="status" className={`${styles.feedback} ${state.status === "ok" ? styles.feedbackOk : styles.feedbackErr}`}>
              {state.message}
            </p>
          ) : null}
          <div className={styles.formActions}>
            <button type="submit" className={styles.primaryBtn} disabled={pending}>
              <Save size={15} aria-hidden="true" />
              <span>{pending ? "Salvando..." : "Salvar controles manuais"}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
