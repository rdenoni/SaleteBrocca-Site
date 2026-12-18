import { AssessmentForm } from "@/components/student/AssessmentForm";
import { formatPercent } from "@/lib/assessments/grading";
import { lessonQuizInstructions } from "@/lib/assessments/lesson-quiz";
import type { StudentAssessment, StudentQuestion } from "@/lib/assessments/student";
import styles from "./LessonQuiz.module.css";

interface LessonQuizProps {
  assessment: StudentAssessment;
  questions: readonly StudentQuestion[];
}

/* Quiz no fim da aula, respondido ali mesmo. Nunca trava a aula nem o "Concluir aula"; só é exigido para o certificado. */
export function LessonQuiz({ assessment, questions }: LessonQuizProps) {
  const { summary } = assessment;
  const paragraphs = lessonQuizInstructions(assessment.instructions);
  return (
    <section className={styles.quiz} aria-labelledby="quiz-da-aula">
      <h2 id="quiz-da-aula" className={styles.heading}>
        Quiz desta aula
      </h2>
      <p className={styles.intro}>
        Responda sobre o que você acabou de assistir. Você pode seguir para a próxima aula sem fazer o quiz, mas ele é
        necessário para receber o certificado.
      </p>
      <p className={styles.rules}>
        Nota mínima: {formatPercent(assessment.passingScorePercent)} ·{" "}
        {summary.attemptsLeft === null
          ? "Tentativas ilimitadas"
          : `Tentativas restantes: ${summary.attemptsLeft} de ${assessment.maxAttempts}`}
      </p>
      {paragraphs.map((text, index) => (
        <p key={index} className={styles.instructions}>
          {text}
        </p>
      ))}
      <AssessmentForm key={assessment.id} assessmentId={assessment.id} questions={questions} summary={summary} />
    </section>
  );
}
