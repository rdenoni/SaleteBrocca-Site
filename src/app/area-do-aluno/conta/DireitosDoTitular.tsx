"use client";

import { Download, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { requestAccountDeletionAction, type DeletionRequestState } from "./actions";
import { exportFilename } from "./meus-dados";
import styles from "./direitos.module.css";

type Notice = { kind: "ok" | "error"; message: string } | null;

const DOWNLOAD_ERROR = "Não foi possível baixar seus dados agora. Nada foi baixado. Tente novamente em instantes.";

async function downloadMyData(): Promise<Notice> {
  try {
    const response = await fetch("/api/aluno/meus-dados", { credentials: "same-origin" });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      return { kind: "error", message: body?.error ?? DOWNLOAD_ERROR };
    }
    const blob = await response.blob();
    const named = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = named ?? exportFilename(new Date());
    document.body.append(link);
    link.click();
    link.remove();
    /* Safari pode cancelar o download se a URL for revogada logo após o clique. */
    const objectUrl = link.href;
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return { kind: "ok", message: `Arquivo gerado: ${link.download}. Confira a pasta de downloads do seu aparelho.` };
  } catch {
    return { kind: "error", message: DOWNLOAD_ERROR };
  }
}

export function DireitosDoTitular() {
  const [download, setDownload] = useState<Notice>(null);
  const [downloading, startDownload] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [deletion, setDeletion] = useState<DeletionRequestState | null>(null);
  const [sending, startSending] = useTransition();
  const requestButton = useRef<HTMLButtonElement>(null);
  const confirmTitle = useRef<HTMLHeadingElement>(null);

  const askConfirmation = () => {
    setDeletion(null);
    setConfirming(true);
    requestAnimationFrame(() => confirmTitle.current?.focus());
  };
  const cancel = () => {
    setConfirming(false);
    requestAnimationFrame(() => requestButton.current?.focus());
  };
  const confirm = () =>
    startSending(async () => {
      const result = await requestAccountDeletionAction().catch(
        (): DeletionRequestState => ({
          status: "error",
          message: "Não foi possível enviar o pedido agora. Nada foi enviado. Tente novamente em instantes.",
        }),
      );
      setDeletion(result);
      setConfirming(false);
    });

  return (
    <div className={styles.rights}>
      <div className={styles.block}>
        <h3 className={styles.heading}>Baixar meus dados</h3>
        <p className={styles.text}>
          Um arquivo com seus dados de cadastro, matrículas, progresso nas aulas, anotações, certificados, avaliações,
          compras, contatos feitos pelo site, chamados de suporte e registros de acesso.
        </p>
        <Button
          variant="outline"
          icon={<Download aria-hidden="true" />}
          disabled={downloading}
          onClick={() => {
            setDownload(null);
            startDownload(async () => setDownload(await downloadMyData()));
          }}
        >
          {downloading ? "Preparando o arquivo…" : "Baixar meus dados"}
        </Button>
        <p className={styles.status} role="status" data-error={download?.kind === "error" ? "" : undefined}>
          {download?.message}
        </p>
      </div>

      <div className={styles.block}>
        <h3 className={styles.heading}>Pedir exclusão da conta</h3>
        <p className={styles.text}>
          A exclusão encerra seu acesso ao curso e não pode ser desfeita. Nada é apagado na hora: seu pedido vai para a
          Encarregada, que responde pelo seu e-mail. Dúvidas: <a href="mailto:contato@saletebrocca.com">contato@saletebrocca.com</a>.
        </p>
        {confirming ? (
          <div className={styles.confirm} role="group" aria-labelledby="conta-exclusao-confirma">
            <h4 id="conta-exclusao-confirma" ref={confirmTitle} tabIndex={-1} className={styles.confirmTitle}>
              Tem certeza que quer pedir a exclusão da conta?
            </h4>
            <p className={styles.text}>Você perde o acesso ao curso e às suas anotações. Isso não pode ser desfeito.</p>
            <div className={styles.actions}>
              <Button variant="primary" icon={<Trash2 aria-hidden="true" />} disabled={sending} onClick={confirm}>
                {sending ? "Enviando…" : "Sim, pedir exclusão"}
              </Button>
              <Button variant="ghost" disabled={sending} onClick={cancel}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" ref={requestButton} className={styles.danger} onClick={askConfirmation}>
            <Trash2 aria-hidden="true" />
            Pedir exclusão da conta
          </button>
        )}
        <p
          className={styles.status}
          role={deletion?.status === "error" ? "alert" : "status"}
          data-error={deletion?.status === "error" ? "" : undefined}
          data-ok={deletion?.status === "ok" ? "" : undefined}
        >
          {deletion?.message}
        </p>
      </div>
    </div>
  );
}
