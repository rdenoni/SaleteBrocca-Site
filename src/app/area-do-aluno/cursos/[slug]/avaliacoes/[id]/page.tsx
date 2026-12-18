import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { AssessmentForm } from "@/components/student/AssessmentForm";
import styles from "@/components/student/AssessmentForm.module.css";
import { StudentShell, studentContentStart } from "@/components/student/StudentShell";
import { formatPercent } from "@/lib/assessments/grading";
import { lessonNumberLabel } from "@/lib/assessments/lesson-quiz";
import { getStudentAssessment } from "@/lib/assessments/student";
import { getCourse } from "@/lib/content/courses";
import { requireStudentSession } from "@/lib/content/student";
import { Reveal } from "@/motion/Reveal";
import { motionTokens } from "@/motion/tokens";

export const metadata: Metadata = { title: "Avaliação | Área do Aluno" };

interface AssessmentPageProps {
  params: Promise<{ slug: string; id: string }>;
}

export default async function AssessmentPage({ params }: AssessmentPageProps) {
  const { slug, id } = await params;
  if (!getCourse(slug)) notFound();
  await requireStudentSession(`/area-do-aluno/cursos/${slug}/avaliacoes/${id}`);
  /* Não publicada, sem matrícula ativa ou na demonstração: não existe para este aluno. */
  const data = await getStudentAssessment(id);
  if (!data || data.assessment.courseSlug !== slug) notFound();

  const { assessment, questions } = data;
  const { summary } = assessment;
  const listHref = `/area-do-aluno/cursos/${slug}/avaliacoes`;
  const isFinal = assessment.kind === "final";
  const eyebrow = isFinal
    ? "Avaliação final"
    : assessment.lessonCode
      ? `Quiz da aula ${lessonNumberLabel(assessment.lessonCode)}`
      : `Quiz do módulo ${assessment.moduleNumber}`;
  const paragraphs = assessment.instructions.split(/\r?\n\s*\n/).filter((text) => text.trim());
  const start = studentContentStart(assessment.title, true);

  return (
    <StudentShell
      eyebrow={eyebrow}
      title={assessment.title}
      course={{ slug, active: "avaliacoes" }}
      activeIsAncestor
    >
      <Reveal trigger="mount" delay={start} className={styles.page}>
        <Link href={listHref} className={styles.back}>
          <ChevronLeft aria-hidden="true" size={18} />
          Voltar às avaliações
        </Link>

        <p className={styles.rules}>
          Nota mínima: {formatPercent(assessment.passingScorePercent)} ·{" "}
          {summary.attemptsLeft === null
            ? "Tentativas ilimitadas"
            : `Tentativas restantes: ${summary.attemptsLeft} de ${assessment.maxAttempts}`}
        </p>

        {paragraphs.length > 0 && (
          <div className={styles.case}>
            {isFinal && <h2 className={styles.heading}>Caso prático</h2>}
            {paragraphs.map((text, index) => (
              <p key={index}>{text}</p>
            ))}
          </div>
        )}

        <AssessmentForm
          key={assessment.id}
          assessmentId={assessment.id}
          backHref={listHref}
          questions={questions}
          summary={summary}
        />
      </Reveal>
    </StudentShell>
  );
}
