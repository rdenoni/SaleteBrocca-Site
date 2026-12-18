import { getAdminAssessmentsSnapshot, type AdminAssessment } from "@/lib/admin/assessments";
import { requireAdmin } from "@/lib/admin/auth";
import { lessonNumberLabel, lessonQuizLabel } from "@/lib/assessments/lesson-quiz";
import { getCourses } from "@/lib/content/courses";
import { AssessmentEditor, NewLessonQuiz, RowActions } from "./AvaliacoesClient";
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
          Um quiz por aula, um por módulo e a avaliação final com caso prático. O aluno só vê o que estiver publicado, e o
          certificado só é liberado quando há uma avaliação final publicada. Os quizzes de aula, quando publicados, também
          são obrigatórios para o certificado.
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
        : getCourses().map((course) => {
          const lessonQuizzes = assessments.filter(
            (row) => row.courseSlug === course.slug && row.kind === "lesson_quiz",
          );
          const taken = new Set(lessonQuizzes.map((row) => row.lessonCode));
          const freeLessons = course.modules.flatMap((courseModule) =>
            courseModule.lessons
              .filter((lesson) => !taken.has(lesson.code))
              .map((lesson) => ({
                code: lesson.code,
                label: `Aula ${lessonNumberLabel(lesson.code)} — ${lesson.title}`,
                moduleLabel: `Módulo ${courseModule.number}: ${courseModule.title}`,
              })),
          );
          return (
            <section key={course.slug} className={cms.panel} aria-label={course.title}>
              <h2 className={cms.panelTitle}>{course.title}</h2>
              <ul className={styles.list}>
                {[...course.modules, null].map((courseModule) => {
                  const moduleNumber = courseModule?.number ?? null;
                  const label = courseModule
                    ? `Módulo ${courseModule.number}: ${courseModule.title}`
                    : "Avaliação final";
                  /* O quiz de aula também tem módulo: só conta o quiz do módulo (ou a final) deste bloco. */
                  const kind = courseModule ? "module_quiz" : "final";
                  const item = assessments.find(
                    (row) => row.courseSlug === course.slug && row.kind === kind && row.moduleNumber === moduleNumber,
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
                        {item ? <AssessmentDetails item={item} /> : null}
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

              <h3 className={cms.panelTitle}>Quizzes das aulas</h3>
              <p className={cms.hint}>
                Um quiz por aula, mostrado ao fim da aula. Publicado, é obrigatório para o certificado (sem travar a
                aula). Perguntas sobre a matéria da própria aula.
              </p>
              {lessonQuizzes.length > 0 ? (
                <ul className={styles.list}>
                  {lessonQuizzes.map((item) => {
                    const label = item.lessonCode ? lessonQuizLabel(item.lessonCode, item.title) : item.title;
                    return (
                      <li key={item.id} className={cms.itemCard}>
                        <div className={cms.itemMeta}>
                          <h4 className={cms.itemTitle}>{label}</h4>
                          <div className={cms.badgeRow}>
                            <span className={`${cms.pill} ${item.isPublished ? cms.pillActive : ""}`}>
                              {item.isPublished ? "Publicada" : "Rascunho"}
                            </span>
                            <span className={cms.pill}>{item.isRequired ? "Obrigatória" : "Opcional"}</span>
                          </div>
                          <AssessmentDetails item={item} />
                        </div>
                        <RowActions
                          courseSlug={course.slug}
                          moduleNumber={item.moduleNumber}
                          assessmentId={item.id}
                          label={label}
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={cms.hint}>Nenhum quiz de aula criado ainda.</p>
              )}
              <NewLessonQuiz courseSlug={course.slug} lessons={freeLessons} />
            </section>
          );
        })}
    </div>
  );
}

function AssessmentDetails({ item }: { item: AdminAssessment }) {
  return (
    <p className={cms.itemDesc}>
      {item.questions.length} pergunta(s) · aprovação {item.passingScorePercent}% · tentativas:{" "}
      {item.maxAttempts ?? "ilimitadas"} · tempo estimado:{" "}
      {item.estimatedMinutes ? `${item.estimatedMinutes} min` : "não informado"}
      <br />
      {item.attemptCount} tentativa(s) feita(s) · {item.passedStudentCount} aluno(s) aprovado(s)
    </p>
  );
}
