"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useState } from "react";
import cms from "@/app/admin/(panel)/cms.module.css";

type CopyState = "idle" | "ok" | "error";

const ICON = { idle: Copy, ok: Check, error: TriangleAlert };

export function CopyButton({ text, label, about }: { text: string; label: string; about: string }) {
  const [state, setState] = useState<CopyState>("idle");
  const Icon = ICON[state];

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("ok");
    } catch {
      setState("error");
    }
  }

  return (
    <button type="button" className={cms.miniBtn} onClick={copy} onBlur={() => setState("idle")} aria-label={`${label}: ${about}`}>
      <Icon size={14} aria-hidden="true" />
      <span role="status">{state === "ok" ? "Copiado" : state === "error" ? "Não copiou: selecione o texto" : label}</span>
    </button>
  );
}
