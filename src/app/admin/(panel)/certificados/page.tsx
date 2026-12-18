import { ArrowLeft, ExternalLink, Search } from "lucide-react";
import Link from "next/link";
import {
  adminDatabaseReady,
  CERTIFICATES_PAGE_SIZE,
  type CertificateDetail,
  getAdminCertificateDetail,
  getAdminCertificates,
  getCertificateSettingsOverview,
  parseCertificateFilters,
  UUID,
} from "@/lib/admin/certificates";
import { requireAdmin } from "@/lib/admin/auth";
import { formatWorkload } from "@/lib/certificates/workload";
import { getCourses } from "@/lib/content/courses";
import { CertificateActions, SettingsCard } from "./CertificadosClient";
import cms from "../cms.module.css";
import styles from "./certificados.module.css";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const formatDate = (iso: string) => dateTime.format(new Date(iso));

const ACTION_LABEL: Record<string, string> = {
  "certificate.issued": "Emitido",
  "certificate.revoked": "Revogado",
  "certificate.reissued": "Reemitido",
};

type SearchParams = { id?: string; q?: string; curso?: string; status?: string; pagina?: string };

function StatusPill({ status }: { status: "issued" | "revoked" }) {
  return (
    <span className={`${cms.pill} ${status === "issued" ? cms.pillActive : styles.pillRevoked}`}>
      {status === "issued" ? "Emitido" : "Revogado"}
    </span>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Detail({ certificate }: { certificate: CertificateDetail }) {
  const revoked = certificate.status === "revoked";
  return (
    <>
      <section className={cms.panel} aria-label="Dados do certificado">
        <div className={cms.panelHead}>
          <h2 className={cms.panelTitle}>Certificado Nº {certificate.number}</h2>
          <a
            href={`/api/admin/certificados/${certificate.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className={cms.primaryBtn}
          >
            <ExternalLink size={16} aria-hidden="true" />
            <span>Ver PDF</span>
          </a>
        </div>
        <dl className={styles.facts}>
          <Fact label="Status">
            <StatusPill status={certificate.status} />
          </Fact>
          <Fact label="Aluno (nome no certificado)">{certificate.studentName}</Fact>
          <Fact label="Conta do aluno">
            {certificate.accountDeleted ? "Conta excluída" : (certificate.studentEmail ?? "E-mail não encontrado")}
          </Fact>
          <Fact label="Curso">{certificate.courseTitle}</Fact>
          <Fact label="Emitido em">{formatDate(certificate.issuedAt)}</Fact>
          <Fact label="Carga horária">
            {formatWorkload(certificate.workloadMinutes)} ({certificate.workloadMinutes} min)
          </Fact>
          <Fact label="Nota da avaliação final (privada)">
            {certificate.finalScore === null ? "Não registrada" : `${certificate.finalScore}%`}
          </Fact>
          <Fact label="Professora">{certificate.instructorName}</Fact>
          {revoked ? (
            <>
              <Fact label="Revogado em">{certificate.revokedAt ? formatDate(certificate.revokedAt) : "—"}</Fact>
              <Fact label="Revogado por">{certificate.revokedBy ?? "Sistema (reembolso ou estorno)"}</Fact>
              <Fact label="Motivo da revogação">{certificate.revocationReason ?? "—"}</Fact>
            </>
          ) : null}
          {certificate.replacesId ? (
            <Fact label="Substitui o certificado">
              <Link href={`/admin/certificados?id=${certificate.replacesId}`}>Abrir o certificado anterior</Link>
            </Fact>
          ) : null}
          {certificate.replacedBy ? (
            <Fact label="Substituído pelo certificado">
              <Link href={`/admin/certificados?id=${certificate.replacedBy.id}`}>Nº {certificate.replacedBy.number}</Link>
            </Fact>
          ) : null}
          <Fact label="Conteúdo programático (cópia da emissão)">{certificate.contentSummary}</Fact>
        </dl>
      </section>

      <CertificateActions
        certificateId={certificate.id}
        number={certificate.number}
        studentName={certificate.studentName}
        canRevoke={!revoked}
        canReissue={!certificate.replacedBy && !certificate.accountDeleted}
      />

      <section className={cms.panel} aria-label="Histórico de ações">
        <h2 className={cms.panelTitle}>Histórico de ações</h2>
        {certificate.history.length ? (
          <div className={cms.tableWrap}>
            <table className={cms.table}>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Ação</th>
                  <th>Quem</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {certificate.history.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDate(entry.createdAt)}</td>
                    <td>{ACTION_LABEL[entry.action] ?? entry.action}</td>
                    <td>{entry.actor}</td>
                    <td className={styles.wrap}>{entry.reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={cms.hint}>Nenhuma ação registrada na auditoria para este certificado.</p>
        )}
        <p className={cms.hint}>
          A reemissão fica registrada no certificado novo; neste aparece a revogação.
        </p>
      </section>
    </>
  );
}

export default async function AdminCertificatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireAdmin("/admin/certificados");
  const live = adminDatabaseReady(session.mode);
  const params = await searchParams;
  const filters = parseCertificateFilters(params);

  const back = (
    <Link href="/admin/certificados" className={`${cms.secondaryBtn} ${styles.back}`}>
      <ArrowLeft size={16} aria-hidden="true" />
      <span>Voltar para a lista</span>
    </Link>
  );

  if (live && params.id) {
    const { error, certificate } = UUID.test(params.id)
      ? await getAdminCertificateDetail(params.id)
      : { error: null, certificate: null };
    return (
      <div className={`${cms.stack} ${styles.page}`}>
        <header className={cms.headerCard}>
          <h1 className={cms.title}>Certificado</h1>
        </header>
        {back}
        {error ? (
          <p role="alert" className={`${cms.feedback} ${cms.feedbackErr}`}>
            {error}
          </p>
        ) : null}
        {certificate ? <Detail certificate={certificate} /> : null}
        {!error && !certificate ? <p className={styles.warning}>Certificado não encontrado.</p> : null}
      </div>
    );
  }

  const [list, settings] = await Promise.all([
    live ? getAdminCertificates(filters) : Promise.resolve({ error: null, rows: [], total: 0 }),
    getCertificateSettingsOverview(live),
  ]);
  const lastPage = Math.max(1, Math.ceil(list.total / CERTIFICATES_PAGE_SIZE));
  const pageHref = (page: number) => {
    const query = new URLSearchParams();
    if (filters.q) query.set("q", filters.q);
    if (filters.course) query.set("curso", filters.course);
    if (filters.status) query.set("status", filters.status);
    if (page > 1) query.set("pagina", String(page));
    const text = query.toString();
    return text ? `/admin/certificados?${text}` : "/admin/certificados";
  };

  return (
    <div className={`${cms.stack} ${styles.page}`}>
      <header className={cms.headerCard}>
        <h1 className={cms.title}>Certificados</h1>
        <p className={cms.subtitle}>
          Certificados de conclusão emitidos, com revogação e reemissão, e a configuração oficial de cada curso. A
          página pública de validação lê o banco ao vivo: uma revogação aparece nela na hora.
        </p>
      </header>

      {!live ? (
        <p className={styles.warning}>Modo demonstração: conecte o Supabase para ver, revogar e reemitir certificados.</p>
      ) : null}

      <section className={cms.panel} aria-label="Certificados emitidos">
        <h2 className={cms.panelTitle}>Emitidos</h2>
        <form method="get" action="/admin/certificados" className={cms.toolbar} role="search">
          <input
            type="search"
            name="q"
            className={cms.searchInput}
            defaultValue={filters.q}
            maxLength={80}
            placeholder="Nome do aluno ou nº do certificado"
            aria-label="Buscar por nome do aluno ou número do certificado"
          />
          <select name="curso" className={cms.filterSelect} defaultValue={filters.course} aria-label="Filtrar por curso">
            <option value="">Todos os cursos</option>
            {getCourses().map((course) => (
              <option key={course.slug} value={course.slug}>
                {course.title}
              </option>
            ))}
          </select>
          <select name="status" className={cms.filterSelect} defaultValue={filters.status} aria-label="Filtrar por status">
            <option value="">Todos os status</option>
            <option value="issued">Emitido</option>
            <option value="revoked">Revogado</option>
          </select>
          <button type="submit" className={cms.primaryBtn}>
            <Search size={16} aria-hidden="true" />
            <span>Buscar</span>
          </button>
        </form>

        {list.error ? (
          <p role="alert" className={`${cms.feedback} ${cms.feedbackErr}`}>
            {list.error}
          </p>
        ) : (
          <>
            <div className={cms.tableWrap}>
              <table className={cms.table}>
                <thead>
                  <tr>
                    <th>Nº</th>
                    <th>Aluno</th>
                    <th>Curso</th>
                    <th>Status</th>
                    <th>Emissão</th>
                    <th>Carga horária</th>
                  </tr>
                </thead>
                <tbody>
                  {list.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        {live ? "Nenhum certificado encontrado para o filtro atual." : "Sem dados no modo demonstração."}
                      </td>
                    </tr>
                  ) : (
                    list.rows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <Link href={`/admin/certificados?id=${row.id}`} className={styles.numberLink}>
                            <code>{row.number}</code>
                          </Link>
                        </td>
                        <td>{row.studentName}</td>
                        <td>{row.courseTitle}</td>
                        <td>
                          <StatusPill status={row.status} />
                        </td>
                        <td>{formatDate(row.issuedAt)}</td>
                        <td>{formatWorkload(row.workloadMinutes)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {live ? (
              <nav className={styles.pager} aria-label="Paginação">
                <span>
                  {list.total} certificado(s) · página {Math.min(filters.page, lastPage)} de {lastPage}
                </span>
                {filters.page > 1 ? (
                  <Link href={pageHref(filters.page - 1)} className={cms.secondaryBtn}>
                    Anterior
                  </Link>
                ) : null}
                {filters.page < lastPage ? (
                  <Link href={pageHref(filters.page + 1)} className={cms.secondaryBtn}>
                    Próxima
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </>
        )}
      </section>

      {settings.map((item) => (
        <SettingsCard key={item.courseSlug} settings={item} />
      ))}
    </div>
  );
}
