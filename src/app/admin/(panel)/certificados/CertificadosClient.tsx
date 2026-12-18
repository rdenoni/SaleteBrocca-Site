"use client";

import { Ban, RefreshCw, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { ActionResult, CourseCertificateSettings } from "@/lib/admin/certificates";
import { formatWorkload, suggestWorkloadMinutes } from "@/lib/certificates/workload";
import { reissueCertificateAction, revokeCertificateAction, saveCertificateSettingsAction } from "./actions";
import cms from "../cms.module.css";
import styles from "./certificados.module.css";

type Feedback = { ok: boolean; message: string; warning?: string; newId?: string };

/* Formulários por onSubmit (não <form action>) para o React não limpar o que foi digitado quando o servidor recusa. */
function useAdminAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  function run(action: () => Promise<ActionResult>, success: string, onDone?: (ok: boolean) => void) {
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await action();
        setFeedback({
          ok: result.ok,
          message: result.ok ? (result.message ?? success) : (result.error ?? "Não foi possível concluir."),
          warning: result.warning,
          newId: result.newId,
        });
        onDone?.(result.ok);
        /* O banco pode ter mudado mesmo com erro (ex.: revogou, mas a auditoria falhou). */
        router.refresh();
      } catch {
        setFeedback({ ok: false, message: "Falha de conexão: não dá para confirmar se salvou. Recarregue a página." });
      }
    });
  }

  const notice: ReactNode = feedback ? (
    <div>
      <p
        role={feedback.ok ? "status" : "alert"}
        className={`${cms.feedback} ${feedback.ok ? cms.feedbackOk : cms.feedbackErr}`}
      >
        {feedback.message}
      </p>
      {feedback.warning ? (
        <p role="alert" className={styles.warning}>
          {feedback.warning}
        </p>
      ) : null}
      {feedback.newId ? (
        <Link href={`/admin/certificados?id=${feedback.newId}`} className={cms.secondaryBtn}>
          Abrir o novo certificado
        </Link>
      ) : null}
    </div>
  ) : null;

  return { pending, run, notice };
}

type Kind = "revoke" | "reissue";
type Step = { kind: Kind; confirming: boolean } | null;

const COPY: Record<Kind, { open: string; confirm: string; help: string; warn: string; ok: string }> = {
  revoke: {
    open: "Revogar certificado",
    confirm: "Confirmar revogação",
    help: "O motivo fica registrado na auditoria e na ficha do certificado.",
    warn: "Isto não pode ser desfeito: o certificado passa a constar como REVOGADO na validação pública.",
    ok: "Certificado revogado. A página pública de validação lê o banco ao vivo e já mostra REVOGADO.",
  },
  reissue: {
    open: "Reemitir certificado",
    confirm: "Confirmar reemissão",
    help: "Use para corrigir nome ou dados. Emite outro certificado com os dados atuais do perfil do aluno e revoga este.",
    warn: "O certificado atual será revogado e um novo, com outro número, será emitido.",
    ok: "Certificado reemitido.",
  },
};

export function CertificateActions({
  certificateId,
  number,
  studentName,
  canRevoke,
  canReissue,
}: {
  certificateId: string;
  number: string;
  studentName: string;
  canRevoke: boolean;
  canReissue: boolean;
}) {
  const { pending, run, notice } = useAdminAction();
  const [step, setStep] = useState<Step>(null);
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const validReason = trimmed.length >= 5 && trimmed.length <= 500;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!step || !validReason) return;
    if (!step.confirming) return setStep({ ...step, confirming: true });
    const { kind } = step;
    const action = kind === "revoke" ? revokeCertificateAction : reissueCertificateAction;
    run(
      () => action(certificateId, trimmed),
      COPY[kind].ok,
      (ok) => {
        setStep(null);
        if (ok) setReason("");
      },
    );
  }

  return (
    <section className={cms.panel} aria-label="Ações sobre o certificado">
      <h2 className={cms.panelTitle}>Ações</h2>
      {!canRevoke && !canReissue ? <p className={cms.hint}>Não há ações disponíveis para este certificado.</p> : null}
      {!step ? (
        <div className={cms.actionRow}>
          {canRevoke ? (
            <button type="button" className={cms.dangerBtn} onClick={() => setStep({ kind: "revoke", confirming: false })}>
              <Ban size={16} aria-hidden="true" />
              <span>{COPY.revoke.open}</span>
            </button>
          ) : null}
          {canReissue ? (
            <button type="button" className={cms.secondaryBtn} onClick={() => setStep({ kind: "reissue", confirming: false })}>
              <RefreshCw size={16} aria-hidden="true" />
              <span>{COPY.reissue.open}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <form onSubmit={submit} className={cms.form}>
          <label className={cms.field}>
            <span className={cms.label}>Justificativa * (de 5 a 500 caracteres)</span>
            <textarea
              className={cms.textarea}
              rows={4}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              readOnly={step.confirming}
              required
              aria-describedby="motivo-ajuda"
            />
            <span id="motivo-ajuda" className={cms.hint}>
              {COPY[step.kind].help} {trimmed.length}/500.
            </span>
          </label>
          {step.confirming ? (
            <p role="alert" className={styles.warning}>
              {COPY[step.kind].warn} Certificado Nº {number}, de {studentName}.
            </p>
          ) : null}
          <div className={cms.formActions}>
            {step.confirming ? (
              <>
                <button type="submit" className={step.kind === "revoke" ? cms.dangerBtn : cms.primaryBtn} disabled={pending}>
                  <span>{pending ? "Processando..." : COPY[step.kind].confirm}</span>
                </button>
                <button type="button" className={cms.secondaryBtn} disabled={pending} onClick={() => setStep({ ...step, confirming: false })}>
                  Voltar
                </button>
              </>
            ) : (
              <>
                <button type="submit" className={cms.primaryBtn} disabled={!validReason}>
                  Continuar
                </button>
                <button type="button" className={cms.secondaryBtn} onClick={() => setStep(null)}>
                  Cancelar
                </button>
              </>
            )}
          </div>
        </form>
      )}
      {notice}
    </section>
  );
}

export function SettingsCard({ settings }: { settings: CourseCertificateSettings }) {
  const { config, workloadInputs } = settings;
  const { pending, run, notice } = useAdminAction();
  const [workload, setWorkload] = useState(config.workloadMinutes === null ? "" : String(config.workloadMinutes));
  const [reading, setReading] = useState(String(config.readingMinutes));

  const readingMinutes = /^\d+$/.test(reading) ? Number(reading) : null;
  const suggestion =
    workloadInputs && readingMinutes !== null
      ? {
          video: Math.round(workloadInputs.videoSeconds / 60),
          assessments: workloadInputs.assessmentMinutes.reduce<number>((sum, value) => sum + (value ?? 0), 0),
          total: suggestWorkloadMinutes({
            videoSeconds: workloadInputs.videoSeconds,
            readingMinutes,
            assessmentMinutes: workloadInputs.assessmentMinutes,
          }),
        }
      : null;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    run(() => saveCertificateSettingsAction(settings.courseSlug, formData), "Configuração salva.");
  }

  const id = `cert-${settings.courseSlug}`;
  return (
    <section className={cms.panel} aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className={cms.panelTitle}>
        Configuração: {settings.courseTitle}
      </h2>
      <p className={styles.warning}>
        Alterar a configuração vale só para os próximos certificados. Os já emitidos guardam uma cópia dos dados da
        época e não mudam.
      </p>
      {settings.error ? (
        <p role="alert" className={`${cms.feedback} ${cms.feedbackErr}`}>
          {settings.error}
        </p>
      ) : null}
      <form onSubmit={save} className={cms.form}>
        <label className={cms.checkboxRow}>
          <input type="checkbox" name="enabled" defaultChecked={config.enabled} />
          <span>Emissão ativada (exige carga horária oficial)</span>
        </label>
        <div className={cms.formGrid}>
          <label className={cms.field}>
            <span className={cms.label}>Carga horária oficial (minutos)</span>
            <input
              className={cms.input}
              name="workload_minutes"
              inputMode="numeric"
              value={workload}
              onChange={(event) => setWorkload(event.target.value)}
              aria-describedby={`${id}-carga`}
            />
            <span id={`${id}-carga`} className={cms.hint}>
              {/^\d+$/.test(workload) && Number(workload) > 0
                ? `Aparece no certificado como ${formatWorkload(Number(workload))}.`
                : "Vazio = sem carga horária confirmada: a emissão não pode ser ativada."}
            </span>
          </label>
          <label className={cms.field}>
            <span className={cms.label}>Leitura do material (minutos)</span>
            <input
              className={cms.input}
              name="reading_minutes"
              inputMode="numeric"
              value={reading}
              onChange={(event) => setReading(event.target.value)}
              required
            />
            <span className={cms.hint}>Só entra na soma sugerida; não aparece no certificado.</span>
          </label>
        </div>

        <div className={styles.suggestion}>
          <strong>Soma sugerida</strong>
          {suggestion && workloadInputs ? (
            <>
              <p>
                Vídeo {suggestion.video} min + Leitura {readingMinutes} min + Avaliações {suggestion.assessments} min ={" "}
                <strong>
                  {suggestion.total} min ({formatWorkload(suggestion.total)})
                </strong>
              </p>
              <p className={cms.hint}>
                Vídeo: soma das durações cadastradas ({workloadInputs.lessonsWithDuration} de{" "}
                {workloadInputs.lessonsTotal} aulas com duração). Avaliações: tempo estimado das obrigatórias e
                publicadas ({workloadInputs.assessmentMinutes.length} no momento; sem tempo informado conta 0).
              </p>
              <button type="button" className={cms.secondaryBtn} onClick={() => setWorkload(String(suggestion.total))}>
                Usar a soma sugerida
              </button>
              <p className={cms.hint}>O botão só preenche o campo; a carga oficial só vale depois de salvar.</p>
            </>
          ) : (
            <p className={cms.hint}>
              {workloadInputs
                ? "Informe os minutos de leitura (número inteiro) para ver a soma."
                : "Indisponível: os dados do banco não foram lidos."}
            </p>
          )}
        </div>

        <div className={cms.formGrid}>
          <label className={cms.field}>
            <span className={cms.label}>Prefixo do número *</span>
            <input className={cms.input} name="number_prefix" defaultValue={config.numberPrefix} maxLength={12} required />
            <span className={cms.hint}>Letras maiúsculas, dígitos e hífens (ex.: SB-DA). Máximo 12.</span>
          </label>
          <label className={cms.field}>
            <span className={cms.label}>Nome da professora no certificado *</span>
            <input className={cms.input} name="instructor_name" defaultValue={config.instructorName} maxLength={120} required />
          </label>
          <label className={`${cms.field} ${cms.fieldFull}`}>
            <span className={cms.label}>Conteúdo programático (opcional)</span>
            <textarea className={cms.textarea} name="content_summary" rows={5} maxLength={2000} defaultValue={config.contentSummary} />
            <span className={cms.hint}>
              Se for igual ao padrão ou ficar vazio, valem os títulos dos módulos separados por “;”. Máximo 2000.
            </span>
          </label>
        </div>
        {notice}
        <div className={cms.formActions}>
          <button type="submit" className={cms.primaryBtn} disabled={pending || Boolean(settings.error)}>
            <Save size={16} aria-hidden="true" />
            <span>{pending ? "Salvando..." : "Salvar configuração"}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
