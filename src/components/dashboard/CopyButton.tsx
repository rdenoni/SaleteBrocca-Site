"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import { useState } from "react";
import cms from "@/app/admin/(panel)/cms.module.css";

type CopyState = "idle" | "ok" | "error";

const ICON = { idle: Copy, ok: Check, error: TriangleAlert };
const RESULT = { idle: "", ok: "Copiado", error: "Não copiou: selecione o texto" };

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
    <>
      <button type="button" className={cms.miniBtn} onClick={copy} onBlur={() => setState("idle")} aria-label={`${label}: ${about}`}>
        <Icon size={14} aria-hidden="true" />
        <span>{RESULT[state] || label}</span>
      </button>
      {/* Fora do botão: dentro dele o leitor de tela só lê o aria-label. */}
      <span role="status" className="visually-hidden">
        {RESULT[state]}
      </span>
    </>
  );
}
