"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";
import { formatPercent, type AttemptSummary } from "@/lib/assessments/grading";
import type { StudentQuestion } from "@/lib/assessments/student";
import { MotionButton } from "@/motion/MotionButton";
import { submitAssessmentAttempt, type AttemptResult } from "@/app/area-do-aluno/assessment-actions";
import styles from "./AssessmentForm.module.css";

interface AssessmentFormProps {
  assessmentId: string;
  /** Destino do botão de saída ("Voltar às avaliações"); sem ele (quiz dentro da aula) o botão não aparece. */
  backHref?: string;
  questions: readonly StudentQuestion[];
  summary: AttemptSummary;
}

function attemptsLeftText(attemptsLeft: number | null): string {
  if (attemptsLeft === null) return "Você pode tentar quantas vezes precisar.";
  if (attemptsLeft === 0) return "Não há mais tentativas.";
  return attemptsLeft === 1 ? "Resta 1 tentativa." : `Restam ${attemptsLeft} tentativas.`;
}

/* Decide aqui (e não na página) entre formulário, resultado e bloqueio: o envio revalida a rota, e o resultado
   precisa continuar na tela depois que o resumo vindo do servidor muda. Nunca mostra gabarito nem o que errou. */
export function AssessmentForm({ assessmentId, backHref, questions, summary }: AssessmentFormProps) {
  const [result, setResult] = useState<AttemptResult>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const resultRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const retrying = useRef(false);

  /* O foco acompanha a troca de conteúdo: no resultado ao enviar, na primeira alternativa ao refazer. */
  useEffect(() => {
    if (result) resultRef.current?.focus();
    else if (retrying.current) {
      retrying.current = false;
      formRef.current?.querySelector("input")?.focus();
    }
  }, [result]);

  /* onSubmit (e não action): um envio recusado não pode limpar o que foi marcado. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answers = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setError(undefined);
    startTransition(async () => {
      try {
        const response = await submitAssessmentAttempt(assessmentId, answers);
        if (response.ok) setResult(response.result);
        else setError(response.error);
      } catch {
        setError("Não foi possível confirmar o envio. Recarregue a página antes de tentar de novo.");
      }
    });
  }

  const back = backHref ? (
    <MotionButton href={backHref} variant="outline">
      Voltar às avaliações
    </MotionButton>
  ) : null;

  if (result) {
    const canRetry = !result.passed && result.attemptsLeft !== 0;
    return (
      <section className={styles.result} data-passed={result.passed} aria-labelledby="resultado">
        {result.passed ? <CircleCheck aria-hidden="true" /> : <CircleX aria-hidden="true" />}
        <h2 id="resultado" ref={resultRef} tabIndex={-1} className={styles.resultTitle}>
          {result.passed ? "Aprovado" : "Não aprovado"}: {formatPercent(result.scorePercent)}
        </h2>
        <p>
          Você acertou {result.correctCount} de {result.questionCount} perguntas.
          {!result.passed && ` ${attemptsLeftText(result.attemptsLeft)}`}
        </p>
        <div className={styles.actions}>
          {canRetry && (
            <MotionButton
              onClick={() => {
                retrying.current = true;
                setResult(undefined);
              }}
            >
              Tentar novamente
            </MotionButton>
          )}
          {back}
        </div>
      </section>
    );
  }

  if (summary.passed || summary.attemptsLeft === 0 || questions.length === 0) {
    return (
      <div className={styles.result} data-passed={summary.passed}>
        {summary.passed ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
        <p className={styles.resultTitle}>
          {summary.passed
            ? `Aprovado: ${formatPercent(summary.bestScore ?? 0)}`
            : summary.attemptsLeft === 0
              ? "Tentativas esgotadas"
              : "Perguntas ainda não disponíveis"}
        </p>
        {summary.passed && <p>Depois da aprovação não são feitas novas tentativas.</p>}
        {back && <div className={styles.actions}>{back}</div>}
      </div>
    );
  }

  return (
    <form ref={formRef} className={styles.form} onSubmit={submit} aria-label="Perguntas da avaliação">
      {questions.map((question, index) => (
        <fieldset key={question.id} className={styles.question}>
          <legend className={styles.legend}>
            <span className={styles.position}>
              Pergunta {index + 1} de {questions.length}
            </span>
            {question.prompt}
          </legend>
          {question.options.map((option) => (
            <label key={option.id} className={styles.option}>
              <input type="radio" name={question.id} value={option.id} required />
              <span>{option.text}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {/* Sempre no DOM para o leitor de tela anunciar o aviso. */}
      <div role="alert">
        {error && (
          <p className={styles.error}>
            <CircleAlert aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
      <MotionButton type="submit" disabled={pending} className={styles.submit}>
        {pending ? (
          <>
            <Spinner size={14} /> Enviando
          </>
        ) : (
          "Enviar respostas"
        )}
      </MotionButton>
    </form>
  );
}
