import { CircleAlert } from "lucide-react";
import type { RepeatPurchase } from "@/lib/admin/repeat-purchases";
import { getCourse } from "@/lib/content/courses";
import styles from "./RepeatPurchaseNotice.module.css";

const SOURCE_LABEL: Record<string, string> = {
  kiwify: "Kiwify",
  hotmart: "Hotmart",
  manual: "liberado no painel",
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

interface RepeatPurchaseNoticeProps {
  /** null: a conferência falhou. */
  items: readonly RepeatPurchase[] | null;
}

/** Aviso do painel para alunos que pagaram por um curso que já tinham. Sem caso nenhum, não aparece. */
export function RepeatPurchaseNotice({ items }: RepeatPurchaseNoticeProps) {
  if (items === null) {
    return (
      <div className={styles.notice} role="status">
        <CircleAlert size={18} aria-hidden="true" />
        <p className={styles.text}>
          <strong>Não foi possível conferir compras repetidas agora.</strong> Recarregue a página. Se continuar, confira
          a chave do Supabase em Integrações e os pedidos na Kiwify.
        </p>
      </div>
    );
  }
  if (items.length === 0) return null;

  return (
    <section className={styles.notice} aria-labelledby="compra-repetida-titulo">
      <CircleAlert size={18} aria-hidden="true" />
      <div className={styles.text}>
        <h2 id="compra-repetida-titulo" className={styles.title}>
          {items.length === 1
            ? "Compra repetida: 1 aluno pagou por um curso que já tinha"
            : `Compra repetida: ${items.length} alunos pagaram por um curso que já tinham`}
        </h2>
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={`${item.email}|${item.courseSlug}`}>
              <strong>{item.email}</strong> · {getCourse(item.courseSlug)?.title ?? item.courseSlug}. Acessos:{" "}
              {item.orders
                .map((order) => `${order.orderId} (${SOURCE_LABEL[order.source] ?? order.source}, ${formatDate(order.createdAt)})`)
                .join("; ")}
              . Reembolse o pedido <strong>{item.refundOrderId}</strong>: o acesso continua pelo outro.
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
