import Link from "next/link";
import { Download, ExternalLink } from "lucide-react";
import { CertificateNameForm } from "@/components/student/CertificateNameForm";
import type { EnsureCertificateResult, StudentCertificate } from "@/lib/certificates/issue";
import { summarizePending } from "@/lib/certificates/pending-summary";
import { formatWorkload } from "@/lib/certificates/workload";
import styles from "./CertificatePanel.module.css";

const SUPPORT_PATH = "/area-do-aluno/suporte";
const NOT_AVAILABLE = "O certificado deste curso ainda não está disponível.";

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

type IssuedFields = Pick<StudentCertificate, "id" | "certificate_number" | "issued_at" | "workload_minutes">;

/* Dados e botões de um certificado emitido. O PDF abre por /api/certificados/[id], que confere o dono a cada pedido. */
export function IssuedCertificate({ certificate }: { certificate: IssuedFields }) {
  const href = `/api/certificados/${certificate.id}`;
  return (
    <>
      <dl className={styles.data}>
        <div>
          <dt>Nº do certificado</dt>
          <dd>{certificate.certificate_number}</dd>
        </div>
        <div>
          <dt>Data de emissão</dt>
          <dd>{dateFormat.format(new Date(certificate.issued_at))}</dd>
        </div>
        <div>
          <dt>Carga horária</dt>
          <dd>{formatWorkload(certificate.workload_minutes)}</dd>
        </div>
      </dl>
      <div className={styles.actions}>
        <a className={styles.button} href={`${href}?modo=ver`} target="_blank" rel="noopener">
          <ExternalLink aria-hidden="true" />
          <span>
            Visualizar certificado<span className="visually-hidden"> (abre em nova aba)</span>
          </span>
        </a>
        <a className={styles.button} data-variant="outline" href={`${href}?modo=baixar`}>
          <Download aria-hidden="true" />
          Baixar certificado em PDF
        </a>
      </div>
    </>
  );
}

function Note({ title, state, children }: { title: string; state?: string; children: React.ReactNode }) {
  return (
    <section className={styles.panel} data-state={state} aria-labelledby="certificado-curso">
      <h2 id="certificado-curso" className={styles.heading}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/* Certificado do curso na página do aluno. `result` é null na demonstração (sem Supabase): não mostra nada. */
export function CertificatePanel({ result }: { result: EnsureCertificateResult | null }) {
  if (!result || (result.status === "unavailable" && result.reason === "unknown_course")) return null;

  if (result.status === "issued") {
    return (
      <Note title="Curso concluído" state="issued">
        <p className={styles.text}>Elegibilidade confirmada: você cumpriu os critérios de conclusão do curso.</p>
        <IssuedCertificate certificate={result.certificate} />
        {result.warning && <p className={styles.warning}>{result.warning}</p>}
      </Note>
    );
  }

  if (result.status === "pending") {
    /* Pendência do curso, não do aluno: não lista o que falta. */
    if (result.pending.some((item) => item.code === "not_available")) {
      return (
        <Note title="Certificado">
          <p className={styles.text}>{NOT_AVAILABLE}</p>
        </Note>
      );
    }
    return (
      <Note title="Para receber o certificado">
        <ul className={styles.pending}>
          {summarizePending(result.pending).map((line) => (
            <li key={line.key}>{line.message}</li>
          ))}
        </ul>
        {result.pending.some((item) => item.code === "name") && <CertificateNameForm />}
      </Note>
    );
  }

  if (result.status === "unavailable") {
    return (
      <Note title="Certificado">
        {result.reason === "revoked" ? (
          <p className={styles.text}>
            Seu certificado foi revogado. Se tiver dúvidas, <Link href={SUPPORT_PATH}>fale com o suporte</Link>.
          </p>
        ) : (
          <p className={styles.text}>{NOT_AVAILABLE}</p>
        )}
      </Note>
    );
  }

  return (
    <Note title="Certificado">
      <p className={styles.text} role="alert">
        Não foi possível verificar seu certificado agora. Tente novamente mais tarde.
      </p>
    </Note>
  );
}
