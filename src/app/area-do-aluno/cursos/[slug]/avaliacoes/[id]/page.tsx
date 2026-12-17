import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { StudentShell, studentContentStart } from "@/components/student/StudentShell";
import { formatPercent } from "@/lib/assessments/grading";
import { getStudentAssessment } from "@/lib/assessments/student";
import { getCourse } from "@/lib/content/courses";
import { requireStudentSession } from "@/lib/content/student";
import { Reveal } from "@/motion/Reveal";
import { motionTokens } from "@/motion/tokens";
import { AssessmentForm } from "./AssessmentForm";
import styles from "./avaliacao.module.css";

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
  const courseHref = `/area-do-aluno/cursos/${slug}`;
  const isFinal = assessment.kind === "final";
  const eyebrow = isFinal ? "Avaliação final" : `Quiz do módulo ${assessment.moduleNumber}`;
  const paragraphs = assessment.instructions.split(/\r?\n\s*\n/).filter((text) => text.trim());
  const start = studentContentStart(assessment.title);

  return (
    <StudentShell eyebrow={eyebrow} title={assessment.title} active="cursos" activeIsAncestor>
      <Reveal trigger="mount" delay={start} className={styles.page}>
        <Link href={courseHref} className={styles.back}>
          <ChevronLeft aria-hidden="true" size={18} />
          Voltar ao curso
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
          courseHref={courseHref}
          questions={questions}
          summary={summary}
        />
      </Reveal>
    </StudentShell>
  );
}
