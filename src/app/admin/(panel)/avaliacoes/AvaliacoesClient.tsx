"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { ActionResult, AdminAssessment, AdminQuestion } from "@/lib/admin/assessments";
import { lessonNumberLabel } from "@/lib/assessments/lesson-quiz";
import {
  createAssessmentAction,
  createQuestionAction,
  deleteAssessmentAction,
  deleteQuestionAction,
  moveQuestionAction,
  updateAssessmentAction,
  updateQuestionAction,
} from "./actions";
import cms from "../cms.module.css";
import styles from "./avaliacoes.module.css";

/* Os formulários enviam por onSubmit (não por <form action>) para o React não limpar o que foi digitado quando
   o servidor recusa. */
function useAdminAction() {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  function run(action: () => Promise<ActionResult>, success: string, onOk?: () => void) {
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await action();
        setFeedback({ ok: result.ok, message: result.ok ? success : (result.error ?? "Não foi possível concluir.") });
        if (result.ok) onOk?.();
      } catch {
        setFeedback({ ok: false, message: "Falha de conexão: não dá para confirmar se salvou. Recarregue a página." });
      }
    });
  }

  const notice = feedback ? (
    <p
      role={feedback.ok ? "status" : "alert"}
      className={`${cms.feedback} ${feedback.ok ? cms.feedbackOk : cms.feedbackErr}`}
    >
      {feedback.message}
    </p>
  ) : null;

  return { pending, run, notice };
}

export function RowActions({
  courseSlug,
  moduleNumber,
  assessmentId,
  label,
}: {
  courseSlug: string;
  moduleNumber: number | null;
  assessmentId: string | null;
  label: string;
}) {
  const { pending, run, notice } = useAdminAction();

  return (
    <>
      <div className={cms.actionRow}>
        {assessmentId ? (
          <Link
            href={`/admin/avaliacoes?id=${assessmentId}`}
            className={cms.secondaryBtn}
            aria-label={`Editar ${label}`}
          >
            <Pencil size={16} aria-hidden="true" />
            <span>Editar</span>
          </Link>
        ) : (
          <button
            type="button"
            className={cms.primaryBtn}
            disabled={pending}
            aria-label={`Criar ${label}`}
            onClick={() => run(() => createAssessmentAction(courseSlug, moduleNumber), "Criada como rascunho.")}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{pending ? "Criando..." : moduleNumber === null ? "Criar avaliação final" : "Criar quiz"}</span>
          </button>
        )}
      </div>
      {notice}
    </>
  );
}

export interface LessonOption {
  code: string;
  label: string;
  moduleLabel: string;
}

/* Cria o quiz de uma aula: o select só oferece as aulas que ainda não têm quiz (um por aula). */
export function NewLessonQuiz({ courseSlug, lessons }: { courseSlug: string; lessons: readonly LessonOption[] }) {
  const { pending, run, notice } = useAdminAction();

  if (lessons.length === 0) return <p className={cms.hint}>Todas as aulas do curso já têm quiz.</p>;

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lessonCode = String(new FormData(event.currentTarget).get("lessonCode") ?? "");
    run(() => createAssessmentAction(courseSlug, null, lessonCode), "Criado como rascunho.");
  }

  const modules = [...new Set(lessons.map((lesson) => lesson.moduleLabel))];
  return (
    <form onSubmit={create} className={cms.form}>
      <label className={cms.field}>
        <span className={cms.label}>Aula do novo quiz *</span>
        <select className={cms.select} name="lessonCode" required defaultValue="">
          <option value="" disabled>
            Escolha a aula
          </option>
          {modules.map((moduleLabel) => (
            <optgroup key={moduleLabel} label={moduleLabel}>
              {lessons
                .filter((lesson) => lesson.moduleLabel === moduleLabel)
                .map((lesson) => (
                  <option key={lesson.code} value={lesson.code}>
                    {lesson.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {notice}
      <div className={cms.formActions}>
        <button type="submit" className={cms.primaryBtn} disabled={pending}>
          <Plus size={16} aria-hidden="true" />
          <span>{pending ? "Criando..." : "Criar quiz de aula"}</span>
        </button>
      </div>
    </form>
  );
}

function QuestionFields({ question }: { question?: AdminQuestion }) {
  return (
    <>
      <label className={cms.field}>
        <span className={cms.label}>Enunciado *</span>
        <textarea className={cms.textarea} name="prompt" defaultValue={question?.prompt} required />
      </label>
      <fieldset className={styles.options}>
        <legend className={cms.label}>Alternativas (de 2 a 6) — marque a correta</legend>
        {["A", "B", "C", "D", "E", "F"].map((letter, index) => {
          const option = question?.options[index];
          return (
            <div key={letter} className={styles.option}>
              <label className={styles.radio}>
                <input
                  type="radio"
                  name="correct"
                  value={index}
                  defaultChecked={option !== undefined && option.id === question?.correctOptionId}
                  required
                />
                <span>{letter}</span>
                <span className={styles.srOnly}> é a correta</span>
              </label>
              <input
                className={cms.input}
                name={`option_${index}`}
                aria-label={`Texto da alternativa ${letter}`}
                placeholder={index < 2 ? "Obrigatória" : "Opcional"}
                defaultValue={option?.text}
                required={index < 2}
              />
            </div>
          );
        })}
      </fieldset>
    </>
  );
}

function QuestionCard({
  question,
  number,
  total,
  removal,
}: {
  question: AdminQuestion;
  number: number;
  total: number;
  /* Vem do editor: o cartão some ao excluir, e a mensagem precisa continuar na tela. */
  removal: ReturnType<typeof useAdminAction>;
}) {
  const { pending, run, notice } = useAdminAction();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    run(() => updateQuestionAction(question.id, formData), "Pergunta salva.");
  }

  return (
    <li className={cms.itemCard}>
      <details>
        <summary className={styles.summary}>
          <strong>Pergunta {number}.</strong> {question.prompt}{" "}
          <span className={cms.pill}>Correta: {question.correctOptionId.toUpperCase()}</span>
        </summary>
        <form onSubmit={save} className={cms.form}>
          <QuestionFields question={question} />
          <div className={cms.formActions}>
            <button type="submit" className={cms.primaryBtn} disabled={pending}>
              <Save size={16} aria-hidden="true" />
              <span>Salvar pergunta</span>
            </button>
          </div>
        </form>
      </details>
      <div className={cms.actionRow}>
        <button
          type="button"
          className={cms.miniBtn}
          disabled={pending || number === 1}
          aria-label={`Subir pergunta ${number}`}
          onClick={() => run(() => moveQuestionAction(question.id, "up"), "Ordem salva.")}
        >
          <ArrowUp size={16} aria-hidden="true" />
          <span>Subir</span>
        </button>
        <button
          type="button"
          className={cms.miniBtn}
          disabled={pending || number === total}
          aria-label={`Descer pergunta ${number}`}
          onClick={() => run(() => moveQuestionAction(question.id, "down"), "Ordem salva.")}
        >
          <ArrowDown size={16} aria-hidden="true" />
          <span>Descer</span>
        </button>
        <button
          type="button"
          className={`${cms.miniBtn} ${cms.miniBtnDanger}`}
          disabled={pending || removal.pending}
          aria-label={`Excluir pergunta ${number}`}
          onClick={() => {
            if (window.confirm(`Excluir a pergunta ${number}? Não dá para desfazer.`)) {
              removal.run(() => deleteQuestionAction(question.id), "Pergunta excluída.");
            }
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
          <span>Excluir</span>
        </button>
      </div>
      {notice}
    </li>
  );
}

export function AssessmentEditor({ assessment }: { assessment: AdminAssessment }) {
  const router = useRouter();
  const settings = useAdminAction();
  const newQuestion = useAdminAction();
  const removal = useAdminAction();
  const questionRemoval = useAdminAction();
  const isFinal = assessment.kind === "final";
  const isLesson = assessment.kind === "lesson_quiz";
  const { attemptCount, passedStudentCount, questions } = assessment;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    settings.run(() => updateAssessmentAction(assessment.id, formData), "Avaliação salva.");
  }

  function addQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    newQuestion.run(
      () => createQuestionAction(assessment.id, formData),
      "Pergunta adicionada.",
      () => form.reset(),
    );
  }

  return (
    <div className={`${cms.stack} ${styles.page}`}>
      <header className={cms.headerCard}>
        <Link href="/admin/avaliacoes" className={`${cms.secondaryBtn} ${styles.back}`}>
          Voltar às avaliações
        </Link>
        <h1 className={cms.title}>{assessment.title}</h1>
        <p className={cms.subtitle}>
          {assessment.lessonCode ? `Quiz da aula ${lessonNumberLabel(assessment.lessonCode)} · ` : ""}
          {assessment.isPublished ? "Publicada" : "Rascunho"} · {attemptCount} tentativa(s) · {passedStudentCount}{" "}
          aluno(s) aprovado(s)
        </p>
      </header>

      <section className={cms.panel} aria-label="Configuração da avaliação">
        <h2 className={cms.panelTitle}>Configuração</h2>
        <form onSubmit={save} className={cms.form}>
          <div className={cms.formGrid}>
            <label className={`${cms.field} ${cms.fieldFull}`}>
              <span className={cms.label}>Título *</span>
              <input className={cms.input} name="title" defaultValue={assessment.title} required />
            </label>
            <label className={`${cms.field} ${cms.fieldFull}`}>
              <span className={cms.label}>{isFinal ? "Texto do caso prático" : "Instruções (opcional)"}</span>
              <textarea
                className={cms.textarea}
                name="instructions"
                rows={isFinal ? 16 : 4}
                defaultValue={assessment.instructions}
              />
            </label>
            <label className={cms.field}>
              <span className={cms.label}>Nota mínima para aprovar (%) *</span>
              <input
                className={cms.input}
                type="number"
                min={1}
                max={100}
                name="passingScorePercent"
                defaultValue={assessment.passingScorePercent}
                required
              />
            </label>
            <label className={cms.field}>
              <span className={cms.label}>Máximo de tentativas</span>
              <input
                className={cms.input}
                type="number"
                min={1}
                max={32767}
                name="maxAttempts"
                placeholder="Ilimitadas"
                defaultValue={assessment.maxAttempts ?? ""}
              />
              <span className={cms.hint}>Vazio = ilimitadas (vale a melhor nota).</span>
            </label>
            <label className={cms.field}>
              <span className={cms.label}>Tempo estimado (minutos)</span>
              <input
                className={cms.input}
                type="number"
                min={1}
                max={32767}
                name="estimatedMinutes"
                defaultValue={assessment.estimatedMinutes ?? ""}
              />
              <span className={cms.hint}>
                Entra na soma sugerida da carga horária do certificado quando a avaliação é obrigatória e está
                publicada.
              </span>
            </label>
          </div>
          {isLesson ? (
            <p className={cms.hint}>
              Quiz de aula publicado é sempre obrigatório para o certificado (e nunca trava a aula).
            </p>
          ) : (
            <label className={cms.checkboxRow}>
              <input type="checkbox" name="isRequired" defaultChecked={assessment.isRequired} />
              <span>Obrigatória para o certificado</span>
            </label>
          )}
          <label className={cms.checkboxRow}>
            <input type="checkbox" name="isPublished" defaultChecked={assessment.isPublished} />
            <span>Publicada (visível para os alunos)</span>
          </label>
          {settings.notice}
          <div className={cms.formActions}>
            <button type="submit" className={cms.primaryBtn} disabled={settings.pending}>
              <Save size={16} aria-hidden="true" />
              <span>{settings.pending ? "Salvando..." : "Salvar avaliação"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className={cms.panel} aria-label="Perguntas">
        <h2 className={cms.panelTitle}>Perguntas ({questions.length})</h2>
        {attemptCount > 0 ? (
          <p className={styles.warning}>
            Esta avaliação já tem {attemptCount} tentativa(s). Editar perguntas não altera notas passadas.
          </p>
        ) : null}
        {questionRemoval.notice}
        {questions.length ? (
          <ol className={styles.list}>
            {questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                question={question}
                number={index + 1}
                total={questions.length}
                removal={questionRemoval}
              />
            ))}
          </ol>
        ) : (
          <p className={cms.hint}>Nenhuma pergunta ainda. Sem perguntas não é possível publicar.</p>
        )}

        <details className={cms.itemCard}>
          <summary className={styles.summary}>
            <strong>Nova pergunta</strong>
          </summary>
          <form onSubmit={addQuestion} className={cms.form}>
            <QuestionFields />
            {newQuestion.notice}
            <div className={cms.formActions}>
              <button type="submit" className={cms.primaryBtn} disabled={newQuestion.pending}>
                <Plus size={16} aria-hidden="true" />
                <span>{newQuestion.pending ? "Salvando..." : "Adicionar pergunta"}</span>
              </button>
            </div>
          </form>
        </details>
      </section>

      <section className={cms.panel} aria-label="Excluir avaliação">
        <h2 className={cms.panelTitle}>Excluir avaliação</h2>
        {attemptCount > 0 ? (
          <p className={cms.hint}>
            Há tentativas de alunos, por isso não dá para excluir. Para tirar do ar, desmarque “Publicada” e salve.
          </p>
        ) : (
          <div className={cms.formActions}>
            <button
              type="button"
              className={cms.dangerBtn}
              disabled={removal.pending}
              onClick={() => {
                if (window.confirm(`Excluir “${assessment.title}” e todas as perguntas? Não dá para desfazer.`)) {
                  removal.run(
                    () => deleteAssessmentAction(assessment.id),
                    "Avaliação excluída.",
                    () => router.replace("/admin/avaliacoes?excluida=1"),
                  );
                }
              }}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>Excluir avaliação</span>
            </button>
          </div>
        )}
        {removal.notice}
      </section>
    </div>
  );
}
