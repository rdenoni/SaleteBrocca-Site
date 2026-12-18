import { getAdminAssessmentsSnapshot } from "@/lib/admin/assessments";
import { requireAdmin } from "@/lib/admin/auth";
import { getCourses } from "@/lib/content/courses";
import { AssessmentEditor, RowActions } from "./AvaliacoesClient";
import cms from "../cms.module.css";
import styles from "./avaliacoes.module.css";

export default async function AdminAssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; excluida?: string }>;
}) {
  await requireAdmin("/admin/avaliacoes");
  const { mode, error, assessments } = await getAdminAssessmentsSnapshot();
  const { id, excluida } = await searchParams;

  const selected = assessments.find((item) => item.id === id);
  if (selected) return <AssessmentEditor key={selected.id} assessment={selected} />;

  return (
    <div className={`${cms.stack} ${styles.page}`}>
      <header className={cms.headerCard}>
        <h1 className={cms.title}>Avaliações</h1>
        <p className={cms.subtitle}>
          Um quiz por módulo e a avaliação final com caso prático. O aluno só vê o que estiver publicado, e o
          certificado só é liberado quando há uma avaliação final publicada.
        </p>
      </header>

      {error ? (
        <p role="alert" className={`${cms.feedback} ${cms.feedbackErr}`}>
          {error}
        </p>
      ) : null}
      {mode === "demo" ? (
        <p className={styles.warning}>Modo demonstração: conecte o Supabase para criar e salvar avaliações.</p>
      ) : null}
      {excluida ? (
        <p role="status" className={`${cms.feedback} ${cms.feedbackOk}`}>
          Avaliação excluída.
        </p>
      ) : null}

      {error
        ? null
        : getCourses().map((course) => (
            <section key={course.slug} className={cms.panel} aria-label={course.title}>
              <h2 className={cms.panelTitle}>{course.title}</h2>
              <ul className={styles.list}>
                {[...course.modules, null].map((courseModule) => {
                  const moduleNumber = courseModule?.number ?? null;
                  const label = courseModule
                    ? `Módulo ${courseModule.number}: ${courseModule.title}`
                    : "Avaliação final";
                  const item = assessments.find(
                    (row) => row.courseSlug === course.slug && row.moduleNumber === moduleNumber,
                  );
                  return (
                    <li key={moduleNumber ?? "final"} className={cms.itemCard}>
                      <div className={cms.itemMeta}>
                        <h3 className={cms.itemTitle}>{label}</h3>
                        <div className={cms.badgeRow}>
                          <span className={`${cms.pill} ${item?.isPublished ? cms.pillActive : ""}`}>
                            {item ? (item.isPublished ? "Publicada" : "Rascunho") : "Não criada"}
                          </span>
                          {item ? (
                            <span className={cms.pill}>{item.isRequired ? "Obrigatória" : "Opcional"}</span>
                          ) : null}
                        </div>
                        {item ? (
                          <p className={cms.itemDesc}>
                            {item.questions.length} pergunta(s) · aprovação {item.passingScorePercent}% · tentativas:{" "}
                            {item.maxAttempts ?? "ilimitadas"} · tempo estimado:{" "}
                            {item.estimatedMinutes ? `${item.estimatedMinutes} min` : "não informado"}
                            <br />
                            {item.attemptCount} tentativa(s) feita(s) · {item.passedStudentCount} aluno(s) aprovado(s)
                          </p>
                        ) : null}
                      </div>
                      <RowActions
                        courseSlug={course.slug}
                        moduleNumber={moduleNumber}
                        assessmentId={item?.id ?? null}
                        label={label}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
    </div>
  );
}
