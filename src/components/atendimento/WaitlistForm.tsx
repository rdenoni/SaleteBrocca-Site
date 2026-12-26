"use client";

import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { ATENDIMENTO_WAITLIST as TEXT } from "@/lib/content/atendimento";
import { PRIVACY_POLICY_VERSION } from "@/lib/content/privacy";
import { compactErrors, validateConsent, validateName, validatePhone } from "@/lib/validation";
import styles from "./WaitlistForm.module.css";

type FieldName = "nome" | "telefone" | "privacidade";
const FIELD_ORDER: readonly FieldName[] = ["nome", "telefone", "privacidade"];

/* Lista de espera: grava um lead (source "avaliacao", tag "lista-de-espera") pelo mesmo POST /api/leads dos outros formulários. */
export function WaitlistForm() {
  const id = useId();
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const nome = String(data.get("nome") ?? "").trim();
    const telefone = String(data.get("telefone") ?? "").trim();
    const nextErrors = compactErrors({
      nome: validateName(nome),
      telefone: validatePhone(telefone),
      privacidade: validateConsent(data.get("privacidade") === "on"),
    });
    setErrors(nextErrors);
    setSubmitError(null);
    setStatus("idle");
    const firstInvalid = FIELD_ORDER.find((name) => nextErrors[name]);
    if (firstInvalid) {
      form.querySelector<HTMLInputElement>(`[name="${firstInvalid}"]`)?.focus();
      return;
    }

    setStatus("sending");
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nome,
          whatsapp: telefone,
          source: "avaliacao",
          tags: ["avaliacao", "lista-de-espera"],
          notes: "Lista de espera pela página /atendimento.",
          website: String(data.get("website") ?? ""),
          /* A validação acima só chega aqui com a caixa marcada. */
          consent: true,
          consentVersion: PRIVACY_POLICY_VERSION,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setSubmitError(payload?.error || "Não foi possível entrar na lista agora. Tente novamente em instantes.");
        setStatus("idle");
        return;
      }
      form.reset();
      setStatus("done");
    } catch {
      setSubmitError("Erro de conexão. Verifique sua internet e tente novamente.");
      setStatus("idle");
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-label={TEXT.open}>
      <div className={styles.field}>
        <label htmlFor={`${id}-nome`}>Nome completo</label>
        <input
          id={`${id}-nome`}
          name="nome"
          autoComplete="name"
          aria-required="true"
          aria-invalid={errors.nome ? true : undefined}
          aria-describedby={errors.nome ? `${id}-nome-erro` : undefined}
        />
        {errors.nome && (
          <p id={`${id}-nome-erro`} className={styles.error}>
            <CircleAlert aria-hidden="true" />
            {errors.nome}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <label htmlFor={`${id}-telefone`}>Telefone com DDD</label>
        <input
          id={`${id}-telefone`}
          name="telefone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-required="true"
          aria-invalid={errors.telefone ? true : undefined}
          aria-describedby={errors.telefone ? `${id}-telefone-erro` : undefined}
        />
        {errors.telefone && (
          <p id={`${id}-telefone-erro`} className={styles.error}>
            <CircleAlert aria-hidden="true" />
            {errors.telefone}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <label className={styles.consent}>
          <input
            type="checkbox"
            name="privacidade"
            aria-invalid={errors.privacidade ? true : undefined}
            aria-describedby={errors.privacidade ? `${id}-privacidade-erro` : undefined}
          />
          <span>
            {TEXT.consent}
            <Link href="/privacidade">política de privacidade</Link>.
          </span>
        </label>
        {errors.privacidade && (
          <p id={`${id}-privacidade-erro`} className={styles.error}>
            <CircleAlert aria-hidden="true" />
            {errors.privacidade}
          </p>
        )}
      </div>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="visually-hidden" />

      <p className={styles.notice}>{TEXT.healthNotice}</p>

      <button type="submit" className={styles.submit} disabled={status === "sending"} aria-busy={status === "sending" || undefined}>
        {status === "sending" ? (
          <>
            <Spinner size={16} /> Enviando...
          </>
        ) : (
          TEXT.submit
        )}
      </button>

      <div role="status" className={styles.statusSlot}>
        {status === "done" && <p className={styles.success}>{TEXT.success}</p>}
        {submitError && (
          <p className={styles.error}>
            <CircleAlert aria-hidden="true" />
            {submitError}
          </p>
        )}
      </div>
    </form>
  );
}
