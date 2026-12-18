import { IssuedCertificate } from "@/components/student/CertificatePanel";
import { getStudentSession } from "@/lib/content/student";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import styles from "./CertificatePanel.module.css";

/* Certificados emitidos em "Meus cursos": continuam acessíveis depois que a matrícula vence (a página do curso exige
   matrícula no prazo). Lê com o login do aluno: o RLS só devolve as linhas dele e só as colunas liberadas. */
export async function MyCertificates() {
  const session = await getStudentSession();
  if (!session) return null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("certificates")
    .select("id, certificate_number, issued_at, workload_minutes, course_title_snapshot")
    .eq("status", "issued") // sem filtrar por user_id: a coluna não tem grant ao aluno, o RLS já limita às linhas dele
    .order("issued_at", { ascending: false });

  if (error) {
    console.error(`Falha ao carregar os certificados: ${error.message}`);
    return (
      <section className={styles.panel} aria-labelledby="meus-certificados">
        <h2 id="meus-certificados" className={styles.heading}>
          Meus certificados
        </h2>
        <p className={styles.text} role="alert">
          Não foi possível carregar seus certificados agora. Tente novamente mais tarde.
        </p>
      </section>
    );
  }
  if (data.length === 0) return null;

  return (
    <section className={styles.panel} data-state="issued" aria-labelledby="meus-certificados">
      <h2 id="meus-certificados" className={styles.heading}>
        Meus certificados
      </h2>
      <ul className={styles.list}>
        {data.map((certificate) => (
          <li key={certificate.id} className={styles.item}>
            <h3 className={styles.text}>
              <strong>{certificate.course_title_snapshot}</strong>
            </h3>
            <IssuedCertificate certificate={certificate} />
          </li>
        ))}
      </ul>
    </section>
  );
}
