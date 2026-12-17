import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, Ban, Clock, SearchX } from "lucide-react";
import { PageBanner } from "@/components/layout/PageBanner";
import { lookupCertificateByToken, type CertificateLookup } from "@/lib/certificates/public-lookup";
import { formatWorkload } from "@/lib/certificates/workload";
import { extractClientIp } from "@/lib/security/rate-limit";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

/* A URL traz o token do certificado: sem Referer e fora dos buscadores. */
export const metadata: Metadata = {
  title: "Validação de certificado",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

const STATES = {
  valid: { badge: "Válido", title: "Certificado válido", Icon: BadgeCheck },
  revoked: { badge: "Revogado", title: "Certificado revogado", Icon: Ban },
  not_found: { badge: "Não encontrado", title: "Certificado não encontrado", Icon: SearchX },
  rate_limited: { badge: "Aguarde", title: "Muitas consultas em pouco tempo", Icon: Clock },
} as const;

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

function fields({ state, certificate }: CertificateLookup): [string, string][] {
  if (!certificate) return [];
  const valid = state === "valid";
  return [
    ["Nome", certificate.student_name_snapshot],
    ["Curso", certificate.course_title_snapshot],
    ...(valid ? [["Carga horária", formatWorkload(certificate.workload_minutes)] as [string, string]] : []),
    ["Data de emissão", formatDate(certificate.issued_at)],
    ...(!valid && certificate.revoked_at
      ? [["Data da revogação", formatDate(certificate.revoked_at)] as [string, string]]
      : []),
    ...(valid ? [["Responsável", certificate.instructor_name_snapshot] as [string, string]] : []),
    ["Nº do certificado", certificate.certificate_number],
  ];
}

export default async function ValidateCertificatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await lookupCertificateByToken(token, extractClientIp(await headers()));
  const { badge, title, Icon } = STATES[result.state];
  const rows = fields(result);

  return (
    <>
      <PageBanner eyebrow="Salete Brocca" title="Validação de certificado" size="compact" />

      <div className={`container ${styles.page}`}>
        <section className={styles.card} data-state={result.state} aria-labelledby="resultado">
          <Image
            src="/brand/logo/logo-lateral-cor.png"
            alt="Salete Brocca"
            width={200}
            height={62}
            className={styles.logo}
          />
          <p className={styles.badge}>
            <Icon aria-hidden="true" />
            {badge}
          </p>
          <h2 id="resultado">{title}</h2>

          {rows.length > 0 && (
            <dl className={styles.list}>
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {result.state === "not_found" && (
            <p>
              Confira se o link está completo ou leia o QR Code do certificado outra vez. Se o problema continuar, fale
              com a gente pela <Link href="/contato">página de contato</Link>.
            </p>
          )}
          {result.state === "rate_limited" && <p>Tente novamente em alguns minutos.</p>}
        </section>
      </div>
    </>
  );
}
