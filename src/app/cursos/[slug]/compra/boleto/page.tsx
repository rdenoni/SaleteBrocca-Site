import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBanner } from "@/components/layout/PageBanner";
import { Button } from "@/components/ui/Button";
import { COURSES_PATH, loginPathWithNext } from "@/lib/auth-paths";
import { getCourse, getCourses } from "@/lib/content/courses";
import { Stagger, StaggerItem } from "@/motion/Stagger";
import { afterBanner } from "@/motion/timeline";
import { motionTokens } from "@/motion/tokens";
import styles from "../confirmada/confirmada.module.css";

interface BoletoPageProps {
  params: Promise<{ slug: string }>;
}

const TITLE = "Boleto gerado";
const START = afterBanner(motionTokens, TITLE);

export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  return getCourses().map((course) => ({ slug: course.slug }));
}

export async function generateMetadata({ params }: BoletoPageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = getCourse(slug);
  if (!course) return {};
  return { title: `${TITLE}: ${course.title}`, robots: { index: false, follow: false } };
}

/* Página de boleto da Kiwify (redirects.boleto_url do produto): o acesso só sai quando o banco compensa o
   pagamento, e a página padrão da Kiwify não explica isso. Estática: não confere o pedido, só orienta. */
export default async function BoletoPage({ params }: BoletoPageProps) {
  const { slug } = await params;
  const course = getCourse(slug);
  if (!course) notFound();

  return (
    <>
      <PageBanner eyebrow={course.title} title={TITLE} size="compact" />

      <div className="container">
        <Stagger trigger="mount" delay={START} className={styles.grid}>
          <StaggerItem>
            <section className={styles.panel} aria-labelledby="boleto-pagar">
              <h2 id="boleto-pagar" className={styles.title}>
                Pague até o vencimento
              </h2>
              <p className={styles.text}>
                O boleto e o código de barras também estão no e-mail da Kiwify. Depois do pagamento, o banco costuma
                levar de 1 a 3 dias úteis para confirmar.
              </p>
            </section>
          </StaggerItem>

          <StaggerItem>
            <section className={styles.panel} aria-labelledby="boleto-acesso">
              <h2 id="boleto-acesso" className={styles.title}>
                Quando o pagamento for confirmado
              </h2>
              <p className={styles.text}>
                Se for sua primeira compra no site, enviamos um convite para criar sua senha da Área do Aluno. Se você
                já tem conta, o curso aparece em Meus cursos.
              </p>
              <Button href={loginPathWithNext(COURSES_PATH)} variant="primary">
                Entrar na Área do Aluno
              </Button>
            </section>
          </StaggerItem>

          <StaggerItem className={styles.full}>
            <p className={styles.note}>
              Pagou e o acesso não chegou em 3 dias úteis? <Link href="/contato#formulario">Fale com a Salete</Link>.
            </p>
          </StaggerItem>
        </Stagger>
      </div>
    </>
  );
}
