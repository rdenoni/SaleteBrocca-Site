"use client";

import { motion, stagger, type Variants } from "motion/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { CircleAlert } from "lucide-react";
import { Field, SelectField, TextAreaField } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { CONTACT_SUBJECTS } from "@/lib/content/contact";
import { PRIVACY_POLICY_VERSION } from "@/lib/content/privacy";
import { AnimatedCheck } from "@/motion/icons";
import { MotionButton } from "@/motion/MotionButton";
import { revealVariants } from "@/motion/Reveal";
import { useEntranceReady } from "@/motion/transitions/useEntranceReady";
import { useMotionTokens } from "@/motion/useMotionTokens";
import {
  compactErrors,
  validateConsent,
  validateMessage,
  validateName,
  validateOptionalEmail,
  validatePhone,
} from "@/lib/validation";
import styles from "./ContactForm.module.css";

interface ContactErrors {
  nome?: string;
  telefone?: string;
  email?: string;
  mensagem?: string;
  privacidade?: string;
}

function readErrors(data: FormData): ContactErrors {
  return compactErrors({
    nome: validateName(String(data.get("nome") ?? "")),
    telefone: validatePhone(String(data.get("telefone") ?? "")),
    email: validateOptionalEmail(String(data.get("email") ?? "")),
    mensagem: validateMessage(String(data.get("mensagem") ?? "")),
    privacidade: validateConsent(data.get("privacidade") === "on"),
  });
}

interface ContactFormProps {
  /** Quando a cascata dos campos começa (s), ao montar e depois da cortina de transição. */
  entranceDelay?: number;
}

/* Valida e envia para POST /api/leads (CRM, caixa de entrada do painel e aviso por e-mail).
   Entrada em cascata, na ordem de leitura: título → nome/telefone → e-mail → assunto → mensagem → consentimento → enviar. */
export function ContactForm({ entranceDelay = 0 }: ContactFormProps) {
  const t = useMotionTokens();
  const ready = useEntranceReady();
  const cascade: Variants = {
    hidden: {},
    visible: {
      transition: { delayChildren: stagger(t.reduced ? 0 : t.stagger.items, { startDelay: t.reduced ? 0 : entranceDelay }) },
    },
  };
  const item = revealVariants("rise", t);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errorCount = Object.keys(errors).length;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const nextErrors = readErrors(data);
    const [firstInvalid] = Object.keys(nextErrors);
    /* flushSync: o foco só vai ao campo depois de o React aplicar aria-invalid/aria-describedby,
       senão o leitor de tela anuncia o campo sem o erro. */
    flushSync(() => {
      setErrors(nextErrors);
      setSubmitted(false);
      setSubmitError(null);
    });
    /* Os erros seguem a ordem dos campos: leva o foco ao primeiro a corrigir. */
    if (firstInvalid) {
      const field = form.elements.namedItem(firstInvalid);
      if (field instanceof HTMLElement) field.focus();
      return;
    }

    const name = String(data.get("nome") ?? "").trim();
    const whatsapp = String(data.get("telefone") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const assunto = String(data.get("assunto") ?? "Contato").trim();
    const mensagem = String(data.get("mensagem") ?? "").trim();
    const website = String(data.get("website") ?? "").trim();

    setSubmitting(true);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          whatsapp,
          email,
          source: "contato",
          tags: ["contato", assunto],
          notes: `[${assunto}] ${mensagem}`,
          website,
          /* A validação acima só chega aqui com a caixa marcada. */
          consent: true,
          consentVersion: PRIVACY_POLICY_VERSION,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setSubmitError(payload?.error || "Não foi possível enviar sua mensagem agora. Tente novamente em instantes.");
        return;
      }
      form.reset();
      setSubmitted(true);
    } catch {
      setSubmitError("Erro de conexão ao enviar sua mensagem. Tente novamente em instantes.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.form
      className={styles.form}
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby="formulario-titulo"
      initial="hidden"
      animate={ready ? "visible" : "hidden"}
      variants={cascade}
    >
      <motion.h2 id="formulario-titulo" className={styles.title} data-reveal="" variants={item}>
        Envie uma mensagem
      </motion.h2>

      <motion.div className={styles.row} data-reveal="" variants={item}>
        <Field id="contato-nome" name="nome" label="Nome completo" autoComplete="name" error={errors.nome} />
        <Field
          id="contato-telefone"
          name="telefone"
          type="tel"
          inputMode="tel"
          label="Telefone"
          autoComplete="tel"
          hint="Com DDD."
          error={errors.telefone}
        />
      </motion.div>
      <motion.div data-reveal="" variants={item}>
        <Field
          id="contato-email"
          name="email"
          type="email"
          label="E-mail (opcional)"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email}
        />
      </motion.div>
      <motion.div data-reveal="" variants={item}>
        <SelectField id="contato-assunto" name="assunto" label="Assunto" options={CONTACT_SUBJECTS} />
      </motion.div>
      <motion.div data-reveal="" variants={item}>
        <TextAreaField
          id="contato-mensagem"
          name="mensagem"
          label="Mensagem"
          hint="Não inclua dados de saúde de crianças ou adolescentes."
          error={errors.mensagem}
        />
      </motion.div>

      <motion.div className={styles.consentWrap} data-reveal="" variants={item}>
        <label className={styles.consent}>
          <input
            type="checkbox"
            name="privacidade"
            aria-invalid={errors.privacidade ? true : undefined}
            aria-describedby={errors.privacidade ? "contato-privacidade-erro" : undefined}
          />
          <span>
            Concordo com o uso dos meus dados para responder a este contato, conforme a{" "}
            <Link href="/privacidade">política de privacidade</Link>.
          </span>
        </label>
        {errors.privacidade && (
          <p id="contato-privacidade-erro" className={styles.error}>
            <CircleAlert aria-hidden="true" />
            {errors.privacidade}
          </p>
        )}
      </motion.div>

      <motion.div className={styles.actions} data-reveal="" variants={item}>
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="visually-hidden"
        />
        <MotionButton type="submit" variant="primary" disabled={submitting} aria-busy={submitting || undefined}>
          {submitting ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <Spinner size={16} />
              Enviando...
            </span>
          ) : (
            "Enviar mensagem"
          )}
        </MotionButton>
        <p className={errorCount > 0 || submitError ? styles.error : styles.status} role="status">
          {errorCount > 0 && (
            <>
              <CircleAlert aria-hidden="true" />
              {errorCount === 1 ? "Corrija o campo destacado." : `Corrija os ${errorCount} campos destacados.`}
            </>
          )}
          {submitError && (
            <>
              <CircleAlert aria-hidden="true" />
              {submitError}
            </>
          )}
          {submitted && (
            <>
              {/* O check se desenha (o traço) a cada envio confirmado. */}
              <AnimatedCheck size={18} />
              Mensagem enviada com sucesso! Retornaremos em breve.
            </>
          )}
        </p>
      </motion.div>
    </motion.form>
  );
}
