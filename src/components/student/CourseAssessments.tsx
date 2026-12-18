import Link from "next/link";
import { ChevronDown, Circle, CircleAlert, CircleCheck, RotateCcw, type LucideIcon } from "lucide-react";
import { formatPercent, type AttemptSummary } from "@/lib/assessments/grading";
import { lessonNumberLabel } from "@/lib/assessments/lesson-quiz";
import type { StudentAssessment } from "@/lib/assessments/student";
import { Stagger, StaggerItem } from "@/motion/Stagger";
import { TextReveal } from "@/motion/TextReveal";
import { afterTitle } from "@/motion/timeline";
import { motionTokens } from "@/motion/tokens";
import type { Course } from "@/types/content";
import styles from "./CourseAssessments.module.css";

function status(summary: AttemptSummary): { id: string; label: string; Icon: LucideIcon } {
  if (summary.passed) {
    return { id: "passed", label: `Aprovada (${formatPercent(summary.bestScore ?? 0)})`, Icon: CircleCheck };
  }
  if (summary.attemptsLeft === 0) return { id: "exhausted", label: "Tentativas esgotadas", Icon: CircleAlert };
  if (summary.attemptsUsed > 0) return { id: "failed", label: "Não aprovada — tente novamente", Icon: RotateCcw };
  return { id: "new", label: "Não iniciada", Icon: Circle };
}

function groupLabel(course: Course, assessment: StudentAssessment): string {
  if (assessment.kind === "final") return "Avaliação final";
  if (assessment.kind === "lesson_quiz" && assessment.lessonCode) {
    return `Aula ${lessonNumberLabel(assessment.lessonCode)}`;
  }
  const courseModule = course.modules.find((item) => item.number === assessment.moduleNumber);
  return `Módulo ${assessment.moduleNumber}${courseModule ? `: ${courseModule.title}` : ""}`;
}

function AssessmentItems({ course, items, delay }: { course: Course; items: readonly StudentAssessment[]; delay: number }) {
  return (
    <Stagger as="ul" className={styles.list} delay={delay}>
      {items.map((assessment) => {
        const { id, label, Icon } = status(assessment.summary);
        return (
          <StaggerItem as="li" key={assessment.id}>
            <Link href={`/area-do-aluno/cursos/${course.slug}/avaliacoes/${assessment.id}`} className={styles.item}>
              <span className={styles.info}>
                <span className={styles.group}>{groupLabel(course, assessment)}</span>
                <span className={styles.title}>{assessment.title}</span>
              </span>
              <span className={styles.status} data-status={id}>
                <Icon aria-hidden="true" />
                {label}
              </span>
            </Link>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: (delay: number) => React.ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={id}>
      <TextReveal as="h2" id={id} className={styles.heading} text={title} />
      {children(afterTitle(motionTokens, title))}
    </section>
  );
}

/* Quizzes das aulas (resumo e lista recolhida), quizzes dos módulos e avaliação final. Só entra o que está
   publicado; sem nenhum, a página mostra o estado vazio (feito pela página). */
export function CourseAssessments({
  course,
  assessments,
}: {
  course: Course;
  assessments: readonly StudentAssessment[];
}) {
  const lessonQuizzes = assessments.filter((item) => item.kind === "lesson_quiz");
  const moduleQuizzes = assessments.filter((item) => item.kind === "module_quiz");
  const final = assessments.filter((item) => item.kind === "final");
  const lessonPassed = lessonQuizzes.filter((item) => item.summary.passed).length;

  return (
    <>
      {lessonQuizzes.length > 0 && (
        <Section id="quizzes-aulas" title="Quizzes das aulas">
          {(delay) => (
            <>
              <p className={styles.summary}>
                <strong>
                  {lessonPassed} de {lessonQuizzes.length}
                </strong>{" "}
                {lessonQuizzes.length === 1 ? "quiz de aula aprovado" : "quizzes de aulas aprovados"}. Cada quiz fica ao
                final da própria aula e é necessário para o certificado.
              </p>
              <details className={styles.details}>
                <summary className={styles.detailsSummary}>
                  <ChevronDown aria-hidden="true" size={20} className={styles.chevron} />
                  Ver os quizzes das aulas
                </summary>
                <AssessmentItems course={course} items={lessonQuizzes} delay={delay} />
              </details>
            </>
          )}
        </Section>
      )}
      {moduleQuizzes.length > 0 && (
        <Section id="quizzes-modulos" title="Quizzes dos módulos">
          {(delay) => <AssessmentItems course={course} items={moduleQuizzes} delay={delay} />}
        </Section>
      )}
      {final.length > 0 && (
        <Section id="avaliacao-final" title="Avaliação final">
          {(delay) => <AssessmentItems course={course} items={final} delay={delay} />}
        </Section>
      )}
    </>
  );
}
