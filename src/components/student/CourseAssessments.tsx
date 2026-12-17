import Link from "next/link";
import { Circle, CircleAlert, CircleCheck, RotateCcw, type LucideIcon } from "lucide-react";
import { formatPercent, type AttemptSummary } from "@/lib/assessments/grading";
import type { StudentAssessment } from "@/lib/assessments/student";
import { Stagger, StaggerItem } from "@/motion/Stagger";
import { TextReveal } from "@/motion/TextReveal";
import { afterTitle } from "@/motion/timeline";
import { motionTokens } from "@/motion/tokens";
import type { Course } from "@/types/content";
import styles from "./CourseAssessments.module.css";

const TITLE = "Avaliações";

function status(summary: AttemptSummary): { id: string; label: string; Icon: LucideIcon } {
  if (summary.passed) {
    return { id: "passed", label: `Aprovada (${formatPercent(summary.bestScore ?? 0)})`, Icon: CircleCheck };
  }
  if (summary.attemptsLeft === 0) return { id: "exhausted", label: "Tentativas esgotadas", Icon: CircleAlert };
  if (summary.attemptsUsed > 0) return { id: "failed", label: "Não aprovada — tente novamente", Icon: RotateCcw };
  return { id: "new", label: "Não iniciada", Icon: Circle };
}

/* Quizzes por módulo e avaliação final do curso. Sem avaliação publicada, a página não muda. */
export function CourseAssessments({
  course,
  assessments,
}: {
  course: Course;
  assessments: readonly StudentAssessment[];
}) {
  if (assessments.length === 0) return null;

  return (
    <section className={styles.section} aria-labelledby="avaliacoes-curso">
      <TextReveal as="h2" id="avaliacoes-curso" className={styles.heading} text={TITLE} />
      <Stagger as="ul" className={styles.list} delay={afterTitle(motionTokens, TITLE)}>
        {assessments.map((assessment) => {
          const { id, label, Icon } = status(assessment.summary);
          const courseModule = course.modules.find((item) => item.number === assessment.moduleNumber);
          return (
            <StaggerItem as="li" key={assessment.id}>
              <Link href={`/area-do-aluno/cursos/${course.slug}/avaliacoes/${assessment.id}`} className={styles.item}>
                <span className={styles.info}>
                  <span className={styles.group}>
                    {assessment.kind === "final"
                      ? "Avaliação final"
                      : `Módulo ${assessment.moduleNumber}${courseModule ? `: ${courseModule.title}` : ""}`}
                  </span>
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
    </section>
  );
}
