import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBanner } from "@/components/layout/PageBanner";
import { Button } from "@/components/ui/Button";
import { COURSES_PATH, RECOVER_PATH, loginPathWithNext } from "@/lib/auth-paths";
import { getCourse, getCourses } from "@/lib/content/courses";
import { Stagger, StaggerItem } from "@/motion/Stagger";
import { afterBanner } from "@/motion/timeline";
import { motionTokens } from "@/motion/tokens";
import styles from "./confirmada.module.css";

interface ConfirmedPageProps {
  params: Promise<{ slug: string }>;
}

const TITLE = "Compra confirmada";
const START = afterBanner(motionTokens, TITLE);

export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  return getCourses().map((course) => ({ slug: course.slug }));
}

export async function generateMetadata({ params }: ConfirmedPageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = getCourse(slug);
  if (!course) return {};
  return { title: `${TITLE}: ${course.title}`, robots: { index: false, follow: false } };
}

/* Página de obrigado da Kiwify (redirects.approved_url do produto): o recibo da Kiwify não leva ao curso,
   então é aqui que o comprador descobre como entrar. Estática: não confere o pedido, só orienta. */
export default async function ConfirmedPage({ params }: ConfirmedPageProps) {
  const { slug } = await params;
  const course = getCourse(slug);
  if (!course) notFound();

  return (
    <>
      <PageBanner eyebrow={course.title} title={TITLE} size="compact" />

      <div className="container">
        <Stagger trigger="mount" delay={START} className={styles.grid}>
          <StaggerItem>
            <section className={styles.panel} aria-labelledby="confirmada-primeira">
              <h2 id="confirmada-primeira" className={styles.title}>
                Primeira compra no site
              </h2>
              <p className={styles.text}>
                Enviamos para o e-mail usado na compra um convite para criar sua senha da Área do Aluno. Ele pode levar
                alguns minutos; confira também o spam e a aba de promoções.
              </p>
            </section>
          </StaggerItem>

          <StaggerItem>
            <section className={styles.panel} aria-labelledby="confirmada-conta">
              <h2 id="confirmada-conta" className={styles.title}>
                Já tem conta
              </h2>
              <p className={styles.text}>O curso já está em Meus cursos. Entre com o seu e-mail e a sua senha.</p>
              <Button href={loginPathWithNext(COURSES_PATH)} variant="primary">
                Entrar na Área do Aluno
              </Button>
            </section>
          </StaggerItem>

          <StaggerItem className={styles.full}>
            <p className={styles.note}>
              Não chegou nada? Use <Link href={RECOVER_PATH}>Esqueci minha senha</Link> com o e-mail da compra ou{" "}
              <Link href="/contato#formulario">fale com a Salete</Link>.
            </p>
          </StaggerItem>
        </Stagger>
      </div>
    </>
  );
}
