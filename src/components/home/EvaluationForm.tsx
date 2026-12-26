"use client";

import { AnimatePresence, motion, stagger, type TargetAndTransition, type Variants } from "motion/react";
import { CircleAlert } from "lucide-react";
import { useId, useState, type ChangeEvent, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { AnimatedCheck } from "@/motion/icons";
import { MotionButton } from "@/motion/MotionButton";
import { Spinner } from "@/components/ui/Spinner";
import { useHoldInView } from "@/motion/pageSequence";
import { revealVariants } from "@/motion/Reveal";
import { TextReveal } from "@/motion/TextReveal";
import { afterTitle } from "@/motion/timeline";
import { TransitionLink } from "@/motion/transitions/TransitionLink";
import { useEntranceReady } from "@/motion/transitions/useEntranceReady";
import { useMotionTokens } from "@/motion/useMotionTokens";
import { HOME_EVALUATION } from "@/lib/content/home";
import { PRIVACY_POLICY_VERSION } from "@/lib/content/privacy";
import { compactErrors, validateConsent, validateName, validatePhone } from "@/lib/validation";
import styles from "./EvaluationForm.module.css";

/* Textos do formulário (home.ts) mais os do aviso de privacidade deste ponto de coleta (LGPD). */
const EVALUATION = {
  ...HOME_EVALUATION,
  consentBefore: "Concordo com o uso dos meus dados para retornar este pedido de avaliação, conforme a ",
  healthNotice: "Informe só os seus dados, como responsável. Não inclua dados de saúde da criança.",
} as const;

type TextFieldName = "nome" | "telefone";
type FieldName = TextFieldName | "privacidade";
type FormErrors = Partial<Record<FieldName, string>>;

const FIELD_ORDER: readonly FieldName[] = ["nome", "telefone", "privacidade"];
const VALIDATORS: Record<TextFieldName, (value: string) => string | undefined> = {
  nome: validateName,
  telefone: validatePhone,
};

/* Mensagem de erro: o layout muda na hora (sem animar altura) e o texto entra com opacidade e uma subida curta.
   Reduzido: só opacidade. O contêiner é uma região viva sempre montada, para o leitor de tela anunciar o texto. */
function FieldError({ id, message }: { id: string; message?: string }) {
  const t = useMotionTokens();
  const offset = t.reduced ? 0 : t.distance.small;

  return (
    <div aria-live="polite">
      <AnimatePresence initial={false}>
        {message ? (
          <motion.div
            key="erro"
            initial={{ opacity: 0, y: offset }}
            animate={{ opacity: 1, y: 0, transition: { duration: t.duration.base, ease: t.ease.out } }}
            exit={{ opacity: 0, y: 0, transition: { duration: t.duration.instant, ease: t.ease.in } }}
          >
            <p id={id} className={styles.error}>
              <CircleAlert aria-hidden="true" />
              {message}
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* O "?" gigante se encaixa: chega girado e menor e assenta com a mola do encaixe.
   Reduzido: só opacidade (escala e giro neutros, sem animar). */
function QuestionMark() {
  const t = useMotionTokens();
  const variants: Variants = t.reduced
    ? {
        hidden: { opacity: 0, scale: 1, rotate: 0, transition: { duration: t.duration.quick, scale: { duration: 0 }, rotate: { duration: 0 } } },
        visible: { opacity: 1, scale: 1, rotate: 0, transition: { duration: t.duration.quick, scale: { duration: 0 }, rotate: { duration: 0 } } },
      }
    : {
        hidden: { opacity: 0, scale: 0.6, rotate: -14 },
        visible: {
          opacity: 1,
          scale: 1,
          rotate: 0,
          transition: { ...t.spring.fit, opacity: { duration: t.duration.gentle, ease: t.ease.out } },
        },
      };

  /* O posicionamento (centralizado) fica no span de fora, em CSS; só o de dentro recebe transform do Motion. */
  return (
    <span className={styles.mark} aria-hidden="true">
      {/* Sem gatilho próprio: herda "hidden" → "visible" da seção (EvaluationSection), junto com os depoimentos. */}
      <motion.span className={styles.markGlyph} data-reveal="" variants={variants}>
        ?
      </motion.span>
    </span>
  );
}

/* Valida os campos e envia para POST /api/leads (CRM, caixa de entrada do painel e aviso por e-mail). */
interface EvaluationFormProps {
  /** "home": título em duas linhas com "?" (padrão). "page": título numa linha, rótulos visíveis e campos em cartão (/avaliacao). */
  variant?: "home" | "page";
  /** Só na página: quando o título começa (s), ao montar e depois da cortina de transição. */
  entranceDelay?: number;
}

/* Passos da cascata da página, na ordem de leitura: nome, telefone, consentimento, enviar, aviso. */
const PAGE_STEPS = 5;

export function EvaluationForm({ variant = "home", entranceDelay = 0 }: EvaluationFormProps) {
  const isPage = variant === "page";
  const id = useId();
  const t = useMotionTokens();
  const ready = useEntranceReady();
  const pageTitle = EVALUATION.titleLines.join(" ");

  /* Página: título → cartão → campos, um a um. Na Home nada disso vale: a entrada vem da EvaluationSection. */
  const step = (n: number): number => (t.reduced ? 0 : n);
  const titleDelay = step(entranceDelay);
  const cardDelay = step(entranceDelay + afterTitle(t, pageTitle));
  const fieldsStart = step(entranceDelay + afterTitle(t, pageTitle) + t.duration.quick);
  /* O que vem abaixo (retrato, Como funciona) espera o último passo já subindo (ordem de leitura). */
  useHoldInView(
    isPage ? step(fieldsStart + (PAGE_STEPS - 1) * t.stagger.items + t.duration.base) : 0,
    isPage ? ready : true,
  );
  const rise = revealVariants("rise", t, cardDelay);
  const riseVisible = rise.visible as TargetAndTransition;
  const card: Variants = {
    hidden: rise.hidden,
    visible: {
      ...riseVisible,
      transition: {
        ...riseVisible.transition,
        delayChildren: stagger(step(t.stagger.items), { startDelay: fieldsStart }),
      },
    },
  };
  const pageForm = isPage ? { initial: "hidden", animate: ready ? "visible" : "hidden", variants: card } : {};
  const pageStep = isPage ? { "data-reveal": "", variants: revealVariants("rise", t) } : {};
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const nome = String(data.get("nome") ?? "").trim();
    const telefone = String(data.get("telefone") ?? "").trim();
    const website = String(data.get("website") ?? "").trim();
    const nextErrors = compactErrors({
      nome: VALIDATORS.nome(nome),
      telefone: VALIDATORS.telefone(telefone),
      privacidade: validateConsent(data.get("privacidade") === "on"),
    });
    const isValid = Object.keys(nextErrors).length === 0;
    /* Confirma o DOM antes de focar: o campo já nasce com aria-invalid e aria-describedby. */
    flushSync(() => {
      setErrors(nextErrors);
      setSubmitted(false);
      setSubmitError(null);
    });
    const firstInvalid = FIELD_ORDER.find((name) => nextErrors[name]);
    if (firstInvalid) {
      form.querySelector<HTMLInputElement>(`[name="${firstInvalid}"]`)?.focus();
      return;
    }
    if (!isValid) return;

    setSubmitting(true);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nome,
          whatsapp: telefone,
          source: "avaliacao",
          tags: ["avaliacao", isPage ? "pagina-avaliacao" : "home"],
          notes: isPage
            ? "Pedido de avaliação enviado pela página /avaliacao."
            : "Pedido de avaliação enviado pela página inicial.",
          website,
          /* A validação acima só chega aqui com a caixa marcada. */
          consent: true,
          consentVersion: PRIVACY_POLICY_VERSION,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setSubmitError(payload?.error || "Não foi possível enviar seu pedido agora. Tente novamente em instantes.");
        return;
      }
      form.reset();
      setSubmitted(true);
    } catch {
      setSubmitError("Erro de conexão ao enviar seu pedido. Verifique sua internet e tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  /* Corrigir o campo limpa o erro dele na hora; o aviso de sucesso some ao voltar a editar. */
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const name = event.target.name as TextFieldName;
    setSubmitted(false);
    if (errors[name] && !VALIDATORS[name](event.target.value)) {
      setErrors((current) => ({ ...current, [name]: undefined }));
    }
  }

  /* Marcar a caixa limpa o erro dela; qualquer mudança esconde o aviso de sucesso. */
  function handleConsentChange(event: ChangeEvent<HTMLInputElement>) {
    setSubmitted(false);
    if (errors.privacidade && event.target.checked) {
      setErrors((current) => ({ ...current, privacidade: undefined }));
    }
  }

  const titleId = `${id}-titulo`;
  const privacidadeErrorId = `${id}-privacidade-erro`;
  const nomeErrorId = `${id}-nome-erro`;
  const telefoneErrorId = `${id}-telefone-erro`;

  /* Na página o rótulo é visível; na Home continua só para leitor de tela. */
  const labelClass = isPage ? styles.pageLabel : "visually-hidden";

  return (
    <>
      {/* Na página o título fica fora do cartão; o form o referencia por aria-labelledby. */}
      {isPage && (
        <TextReveal
          as="h2"
          id={titleId}
          className={styles.pageTitle}
          text={pageTitle}
          trigger="mount"
          play={ready}
          delay={titleDelay}
        />
      )}
      <motion.form
        className={isPage ? `${styles.form} ${styles.formPage}` : styles.form}
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby={titleId}
        data-reduced={t.reduced ? "" : undefined}
        data-reveal={isPage ? "" : undefined}
        {...pageForm}
      >
      {!isPage && (
        <div className={styles.head}>
          <QuestionMark />
          {/* As duas linhas do título ficam como no site; leitores de tela recebem a frase numa linha só. */}
          <TextReveal as="h2" id={titleId} className={styles.title} text={EVALUATION.titleLines.join("\n")} />
        </div>
      )}

      <motion.div className={styles.field} data-invalid={errors.nome ? "" : undefined} {...pageStep}>
        <label htmlFor={`${id}-nome`} className={labelClass}>
          {EVALUATION.nameLabel}
        </label>
        <div className={styles.control}>
          <input
            id={`${id}-nome`}
            name="nome"
            className={styles.input}
            autoComplete="name"
            placeholder={EVALUATION.namePlaceholder}
            aria-required="true"
            aria-invalid={errors.nome ? true : undefined}
            aria-describedby={errors.nome ? nomeErrorId : undefined}
            onChange={handleChange}
          />
          <span className={styles.underline} aria-hidden="true" />
        </div>
        <FieldError id={nomeErrorId} message={errors.nome} />
      </motion.div>

      <motion.div className={styles.field} data-invalid={errors.telefone ? "" : undefined} {...pageStep}>
        <label htmlFor={`${id}-telefone`} className={labelClass}>
          {EVALUATION.phoneLabel}
        </label>
        <div className={styles.control}>
          <input
            id={`${id}-telefone`}
            name="telefone"
            type="tel"
            inputMode="tel"
            className={styles.input}
            autoComplete="tel"
            placeholder={EVALUATION.phonePlaceholder}
            aria-required="true"
            aria-invalid={errors.telefone ? true : undefined}
            aria-describedby={errors.telefone ? telefoneErrorId : undefined}
            onChange={handleChange}
          />
          <span className={styles.underline} aria-hidden="true" />
        </div>
        <FieldError id={telefoneErrorId} message={errors.telefone} />
      </motion.div>

      <motion.div className={styles.consentWrap} {...pageStep}>
        <label className={styles.consent}>
          <input
            type="checkbox"
            name="privacidade"
            aria-invalid={errors.privacidade ? true : undefined}
            aria-describedby={errors.privacidade ? privacidadeErrorId : undefined}
            onChange={handleConsentChange}
          />
          <span>
            {EVALUATION.consentBefore}
            <TransitionLink href={EVALUATION.privacyLink.href}>{EVALUATION.privacyLink.label}</TransitionLink>.
          </span>
        </label>
        <FieldError id={privacidadeErrorId} message={errors.privacidade} />
      </motion.div>

      <motion.div className={styles.actions} {...pageStep}>
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="visually-hidden"
        />
        <MotionButton
          type="submit"
          variant={isPage ? "primary" : "outline"}
          disabled={submitting}
          aria-busy={submitting || undefined}
        >
          {submitting ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <Spinner size={16} />
              Enviando...
            </span>
          ) : (
            EVALUATION.submit
          )}
        </MotionButton>
      </motion.div>

      <motion.p className={styles.privacy} {...pageStep}>
        {EVALUATION.healthNotice}
      </motion.p>

      {/* Região viva sempre montada: o texto de sucesso ou erro entra nela e é anunciado. */}
      <div role="status" className={styles.statusSlot}>
        <AnimatePresence initial={false}>
          {submitted ? (
            <motion.p
              key="sucesso"
              className={styles.status}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: t.duration.base, ease: t.ease.out } }}
              exit={{ opacity: 0, transition: { duration: t.duration.instant, ease: t.ease.in } }}
            >
              <AnimatedCheck size={24} />
              {EVALUATION.success}
            </motion.p>
          ) : submitError ? (
            <motion.p
              key="erro-envio"
              className={styles.error}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: t.duration.base, ease: t.ease.out } }}
              exit={{ opacity: 0, transition: { duration: t.duration.instant, ease: t.ease.in } }}
            >
              <CircleAlert aria-hidden="true" />
              {submitError}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
      </motion.form>
    </>
  );
}
