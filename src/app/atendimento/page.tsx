import type { Metadata } from "next";
import { GraduationCap, MapPin, Users } from "lucide-react";
import { WaitlistForm } from "@/components/atendimento/WaitlistForm";
import { PageBanner } from "@/components/layout/PageBanner";
import { WhatsAppLink } from "@/components/ui/WhatsAppLink";
import { getAdminSiteLinks } from "@/lib/admin/cms";
import { getAtendimentoSettings } from "@/lib/atendimento/settings";
import {
  ATENDIMENTO_FAMILIES as FAMILIES,
  ATENDIMENTO_NETWORK as NETWORK,
  ATENDIMENTO_PAGE as PAGE,
  ATENDIMENTO_PATHS as PATHS,
  ATENDIMENTO_PROFESSIONALS as PROFESSIONALS,
  ATENDIMENTO_WAITLIST as WAITLIST,
} from "@/lib/content/atendimento";
import { WHATSAPP } from "@/lib/content/contact";
import { MotionButton } from "@/motion/MotionButton";
import { Reveal } from "@/motion/Reveal";
import styles from "./atendimento.module.css";

export const metadata: Metadata = {
  title: PAGE.title,
  description: PAGE.description,
  alternates: { canonical: "/atendimento" },
};

/* As configurações vêm do painel (/admin/atendimento); o painel revalida esta rota ao salvar. */
export default async function AtendimentoPage() {
  const [{ agendaUrl, professionals }, siteLinks] = await Promise.all([getAtendimentoSettings(), getAdminSiteLinks()]);
  const whatsappHref = siteLinks.whatsappHref.trim() || siteLinks.social.whatsapp.trim() || WHATSAPP.href || null;
  const hasNetwork = professionals.length > 0;

  return (
    <>
      <PageBanner title={PAGE.title} subtitle={PAGE.subtitle}>
        <div className={styles.paths}>
          <a href={PATHS.families.href} className={styles.path}>
            <span className={styles.pathIcon}>
              <Users aria-hidden="true" />
            </span>
            <span className={styles.pathText}>
              <span className={styles.pathEyebrow}>{PATHS.families.eyebrow}</span>
              <span className={styles.pathTitle}>{PATHS.families.title}</span>
              <span className={styles.pathDesc}>{PATHS.families.text}</span>
            </span>
          </a>
          <a href={PATHS.professionals.href} className={styles.path}>
            <span className={styles.pathIcon}>
              <GraduationCap aria-hidden="true" />
            </span>
            <span className={styles.pathText}>
              <span className={styles.pathEyebrow}>{PATHS.professionals.eyebrow}</span>
              <span className={styles.pathTitle}>{PATHS.professionals.title}</span>
              <span className={styles.pathDesc}>{PATHS.professionals.text}</span>
            </span>
          </a>
        </div>
      </PageBanner>

      <section id="familias" className={styles.families} aria-labelledby="familias-titulo">
        <div className={`container ${styles.familiesGrid}`}>
          <Reveal className={styles.familiesText}>
            <h2 id="familias-titulo" className={styles.heading}>
              {FAMILIES.title}
            </h2>
            <p className={styles.lead}>{FAMILIES.intro}</p>
            <ol className={styles.steps}>
              {FAMILIES.steps.map((step, index) => (
                <li key={step.title} className={styles.step}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className={styles.stepTitle}>{step.title}</h3>
                    {"items" in step ? (
                      <ul className={styles.stepList}>
                        {step.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className={styles.stepText}>{step.text}</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Reveal>

          <Reveal className={styles.agenda}>
            {agendaUrl ? (
              <>
                <div className={styles.agendaHead}>
                  <h3 className={styles.agendaTitle}>{FAMILIES.agendaTitle}</h3>
                  <span className={styles.agendaMeta}>{FAMILIES.agendaMeta}</span>
                </div>
                <iframe
                  src={agendaUrl}
                  title="Agenda de atendimento online"
                  className={styles.agendaFrame}
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
                <p className={styles.agendaNote}>{FAMILIES.agendaNote}</p>
              </>
            ) : (
              <>
                <h3 className={styles.agendaTitle}>{FAMILIES.whatsappTitle}</h3>
                <p className={styles.agendaNote}>{FAMILIES.whatsappText}</p>
                {whatsappHref ? (
                  <WhatsAppLink href={whatsappHref} className={styles.solidBtn}>
                    {FAMILIES.whatsappCta}
                  </WhatsAppLink>
                ) : (
                  <MotionButton href="/contato" variant="primary" withCurtain>
                    Falar com a clínica
                  </MotionButton>
                )}
              </>
            )}
          </Reveal>
        </div>

        <Reveal className={`container ${styles.waitlist}`}>
          <div className={styles.waitlistBox}>
            <div className={styles.waitlistCopy}>
              <h3 className={styles.waitlistTitle}>{WAITLIST.title}</h3>
              <p className={styles.waitlistText}>
                {WAITLIST.textBase}
                {hasNetwork ? WAITLIST.textWithNetwork : "."}
              </p>
            </div>
            <div className={styles.waitlistActions}>
              <details id="lista-de-espera" className={styles.waitlistDetails}>
                <summary className={styles.outlineBtn}>{WAITLIST.open}</summary>
                <WaitlistForm />
              </details>
              {hasNetwork && (
                <a href="#habilitados" className={styles.solidBtn}>
                  {WAITLIST.networkLink}
                </a>
              )}
            </div>
          </div>
        </Reveal>
      </section>

      <section id="profissionais" className={styles.pros} data-surface="dark" aria-labelledby="profissionais-titulo">
        <div className={`container ${styles.prosGrid}`}>
          <Reveal className={styles.prosText}>
            <h2 id="profissionais-titulo" className={`${styles.heading} ${styles.onDark}`}>
              {PROFESSIONALS.title}
            </h2>
            <p className={`${styles.lead} ${styles.onDark}`}>{PROFESSIONALS.intro}</p>
            <ul className={styles.tags}>
              {PROFESSIONALS.tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <MotionButton href={PROFESSIONALS.cta.href} variant="primary" withCurtain>
              {PROFESSIONALS.cta.label}
            </MotionButton>
          </Reveal>

          <Reveal as="ol" className={styles.prosSteps}>
            {PROFESSIONALS.steps.map((step, index) => (
              <li key={step.title} className={styles.prosStep}>
                <span className={`${styles.stepNumber} ${styles.stepNumberCyan}`} aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <h3 className={styles.prosStepTitle}>{step.title}</h3>
                  <p className={styles.prosStepText}>{step.text}</p>
                </div>
              </li>
            ))}
          </Reveal>
        </div>
      </section>

      {hasNetwork && (
        <section id="habilitados" className={styles.network} aria-labelledby="habilitados-titulo">
          <div className="container">
            <Reveal>
              <h2 id="habilitados-titulo" className={styles.heading}>
                {NETWORK.title}
              </h2>
              <p className={styles.lead}>{NETWORK.intro}</p>
            </Reveal>
            <ul className={styles.cards}>
              {professionals.map((pro) => (
                <li key={`${pro.name}-${pro.contactUrl}`} className={styles.card}>
                  <div className={styles.cardHead}>
                    <span className={styles.avatar} aria-hidden="true">
                      {pro.name.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <h3 className={styles.cardName}>{pro.name}</h3>
                      {pro.role && <p className={styles.cardRole}>{pro.role}</p>}
                    </div>
                  </div>
                  {pro.place && (
                    <p className={styles.cardPlace}>
                      <MapPin aria-hidden="true" />
                      {pro.place}
                    </p>
                  )}
                  <a
                    href={pro.contactUrl}
                    className={styles.outlineBtn}
                    target={pro.contactUrl.startsWith("mailto:") ? undefined : "_blank"}
                    rel="noopener noreferrer"
                    aria-label={`${NETWORK.contact}: ${pro.name}`}
                  >
                    {NETWORK.contact}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
