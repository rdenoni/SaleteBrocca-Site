import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MaterialsList } from "@/components/student/MaterialsList";
import { StudentShell, studentContentStart } from "@/components/student/StudentShell";
import { COURSES_PATH } from "@/lib/auth-paths";
import { getCourse, getCourses } from "@/lib/content/courses";
import { getEnrolledCourse, getMaterials, requireStudentSession } from "@/lib/content/student";
import { MotionPace, STUDENT_PACE } from "@/motion/MotionPace";

const TITLE = "Materiais";

interface CourseMaterialsPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  /* Catálogo inteiro: a matrícula é conferida na página, a cada requisição. */
  return getCourses().map((course) => ({ slug: course.slug }));
}

export async function generateMetadata({ params }: CourseMaterialsPageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = getCourse(slug);
  return course ? { title: `Materiais de ${course.title} | Área do Aluno` } : {};
}

/* Só os materiais deste curso (StudentMaterial.courseSlug). O download segue por /api/materiais/<id>, que confere a
   matrícula ativa a cada pedido: esta página só lista. Movimento: banner → barra do curso → lista (ver MaterialsList). */
export default async function CourseMaterialsPage({ params }: CourseMaterialsPageProps) {
  const { slug } = await params;
  if (!getCourse(slug)) notFound();
  await requireStudentSession(`/area-do-aluno/cursos/${slug}/materiais`);
  /* Sem matrícula ativa não há conteúdo do curso. */
  const course = await getEnrolledCourse(slug);
  if (!course) redirect(COURSES_PATH);

  return (
    <MotionPace pace={STUDENT_PACE}>
      <StudentShell eyebrow={course.title} title={TITLE} course={{ slug: course.slug, active: "materiais" }}>
        <MaterialsList materials={getMaterials(course.slug)} emptyDelay={studentContentStart(TITLE, true)} />
      </StudentShell>
    </MotionPace>
  );
}
