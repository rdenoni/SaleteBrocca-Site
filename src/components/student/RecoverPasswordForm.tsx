"use client";

import { motion } from "motion/react";
import { useActionState, useEffect, useRef } from "react";
import { CircleAlert, MailCheck } from "lucide-react";
import { requestPasswordReset } from "@/app/area-do-aluno/auth-actions";
import { Field } from "@/components/ui/Field";
import { MotionButton } from "@/motion/MotionButton";
import { INITIAL_AUTH_STATE } from "@/lib/auth-form-state";
import { RECOVER_PATH } from "@/lib/auth-paths";
import { useAuthCascade } from "./AuthCard";
import styles from "./LoginForm.module.css";
import { useFocusFirstError } from "./useFocusFirstError";

const FIELD_IDS = { email: "recuperar-email", senha: "", confirmacao: "" } as const;

/* Pede o link de nova senha. A confirmação é sempre a mesma, exista a conta ou não.
   Entrada em cascata: e-mail → enviar link. Depois do envio, o formulário dá lugar a um quadro de confirmação bem
   visível (com o e-mail digitado e o que fazer a seguir), porque uma linha discreta embaixo do botão passava batido. */
export function RecoverPasswordForm() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, INITIAL_AUTH_STATE);
  const { ready, cascade, item } = useAuthCascade();
  const doneTitle = useRef<HTMLHeadingElement>(null);
  useFocusFirstError(state, FIELD_IDS, ["email"]);

  /* Leva o foco ao título da confirmação: quem usa leitor de tela ou teclado sabe na hora que deu certo. */
  useEffect(() => {
    if (state.success) doneTitle.current?.focus();
  }, [state]);

  if (state.success) {
    return (
      <div className={styles.done} role="status">
        <span className={styles.doneIcon} aria-hidden="true">
          <MailCheck />
        </span>
        <h2 ref={doneTitle} tabIndex={-1} className={styles.doneTitle}>
          Confira seu e-mail
        </h2>
        <p className={styles.doneText}>
          {state.success}
          {state.email ? (
            <>
              {" "}
              E-mail informado: <strong>{state.email}</strong>
            </>
          ) : null}
        </p>
        <ul className={styles.doneList}>
          <li>Pode levar alguns minutos para chegar.</li>
          <li>Confira também o spam e a aba Promoções.</li>
          <li>Abra o link e clique em Continuar para criar a nova senha.</li>
        </ul>
        <form action={formAction} className={styles.doneActions}>
          <input type="hidden" name="email" value={state.email ?? ""} />
          <MotionButton type="submit" variant="outline" disabled={pending} aria-busy={pending}>
            {pending ? "Enviando…" : "Enviar de novo"}
          </MotionButton>
          <a href={RECOVER_PATH}>Usar outro e-mail</a>
        </form>
      </div>
    );
  }

  return (
    <motion.form
      className={styles.form}
      action={formAction}
      noValidate
      aria-labelledby="page-title"
      initial="hidden"
      animate={ready ? "visible" : "hidden"}
      variants={cascade}
    >
      <motion.div data-reveal="" variants={item}>
        <Field
          id="recuperar-email"
          name="email"
          type="email"
          label="E-mail"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state.email}
          error={state.fieldErrors?.email}
        />
      </motion.div>

      <motion.div data-reveal="" variants={item}>
        <MotionButton type="submit" variant="primary" className={styles.submit} disabled={pending} aria-busy={pending}>
          {pending ? "Enviando…" : "Enviar link"}
        </MotionButton>
      </motion.div>

      <div className={styles.status} aria-live="polite">
        {state.error && (
          <p className={styles.alert} role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <span>{state.error}</span>
          </p>
        )}
      </div>
    </motion.form>
  );
}
