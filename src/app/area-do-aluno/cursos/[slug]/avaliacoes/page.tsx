import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CircleAlert, ClipboardCheck } from "lucide-react";
import { CertificatePanel } from "@/components/student/CertificatePanel";
import { CourseAssessments } from "@/components/student/CourseAssessments";
import { StudentShell, studentContentStart } from "@/components/student/StudentShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { listCourseAssessments } from "@/lib/assessments/student";
import { COURSES_PATH } from "@/lib/auth-paths";
import { ensureCertificate } from "@/lib/certificates/issue";
import { getCourse, getCourses } from "@/lib/content/courses";
import { getEnrolledCourse, requireStudentSession } from "@/lib/content/student";
import { Reveal } from "@/motion/Reveal";

const TITLE = "Avaliações";

interface CourseAssessmentsPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  /* Catálogo inteiro: a matrícula é conferida na página, a cada requisição. */
  return getCourses().map((course) => ({ slug: course.slug }));
}

export async function generateMetadata({ params }: CourseAssessmentsPageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = getCourse(slug);
  return course ? { title: `Avaliações de ${course.title} | Área do Aluno` } : {};
}

/* Certificado, quizzes das aulas, quizzes dos módulos e avaliação final do curso. Movimento (ordem de leitura): banner →
   barra do curso → certificado (ao montar) → seções por viewport, cada uma com o título antes da lista. */
export default async function CourseAssessmentsPage({ params }: CourseAssessmentsPageProps) {
  const { slug } = await params;
  if (!getCourse(slug)) notFound();
  const session = await requireStudentSession(`/area-do-aluno/cursos/${slug}/avaliacoes`);
  /* Sem matrícula ativa não há conteúdo do curso (o certificado já emitido continua em "Meus cursos"). */
  const course = await getEnrolledCourse(slug);
  if (!course) redirect(COURSES_PATH);

  /* Devolve o certificado existente ou emite se já estiver elegível; sem sessão (demonstração) não há certificado. */
  const [assessments, certificate] = await Promise.all([
    listCourseAssessments(course.slug),
    session ? ensureCertificate(session.userId, course.slug) : null,
  ]);

  return (
    <StudentShell eyebrow={course.title} title={TITLE} course={{ slug: course.slug, active: "avaliacoes" }}>
      <CertificatePanel result={certificate} />
      {assessments === null ? (
        <Reveal trigger="mount" delay={studentContentStart(TITLE, true)}>
          <div role="alert">
            <EmptyState
              icon={<CircleAlert />}
              title="Avaliações indisponíveis no momento"
              text="Não foi possível carregar as avaliações. Tente novamente em instantes."
            />
          </div>
        </Reveal>
      ) : (
        <CourseAssessments course={course} assessments={assessments} />
      )}
      {assessments?.length === 0 && (
        <Reveal trigger="mount" delay={studentContentStart(TITLE, true)}>
          <EmptyState
            icon={<ClipboardCheck />}
            title="Nenhuma avaliação publicada ainda"
            text="Os quizzes das aulas, dos módulos e a avaliação final aparecem aqui quando forem publicados."
          />
        </Reveal>
      )}
    </StudentShell>
  );
}
