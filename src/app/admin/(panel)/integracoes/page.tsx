import { requireAdmin } from "@/lib/admin/auth";
import { getIntegrationFieldsStatus } from "@/lib/admin/secrets";
import styles from "../cms.module.css";
import { IntegracoesClient } from "./IntegracoesClient";

export default async function AdminIntegracoesPage() {
  await requireAdmin("/admin/integracoes");
  const fields = await getIntegrationFieldsStatus().catch(() => null);

  if (!fields) {
    return (
      <div className={styles.stack}>
        <header className={styles.headerCard}>
          <h1 className={styles.title}>Variáveis & Chaves de Integração</h1>
        </header>
        <p role="alert" className={`${styles.feedback} ${styles.feedbackErr}`}>
          Não foi possível ler as chaves salvas no banco. Nada foi alterado; recarregue a página em instantes.
        </p>
      </div>
    );
  }

  return <IntegracoesClient fields={fields} />;
}
