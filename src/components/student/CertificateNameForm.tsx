"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/Field";
import { saveCertificateName, type CertificateNameState } from "@/app/area-do-aluno/certificate-actions";
import styles from "./CertificatePanel.module.css";

const INITIAL: CertificateNameState = { status: "idle", message: "" };

export function CertificateNameForm() {
  const [state, action, pending] = useActionState(saveCertificateName, INITIAL);

  return (
    <form action={action} className={styles.form}>
      <Field
        id="certificado-nome"
        name="fullName"
        label="Nome completo para o certificado"
        hint="Seu nome aparecerá no certificado exatamente como você digitar aqui. Depois da emissão, você não poderá alterá-lo; para corrigir, fale com o suporte."
        autoComplete="name"
        required
        minLength={3}
        maxLength={120}
        error={state.status === "error" ? state.message : undefined}
      />
      <button type="submit" className={`${styles.button} ${styles.formSubmit}`} disabled={pending}>
        {pending ? "Salvando…" : "Salvar nome"}
      </button>
      <p className={styles.formStatus} role="status">
        {state.status === "ok" ? state.message : ""}
      </p>
    </form>
  );
}
