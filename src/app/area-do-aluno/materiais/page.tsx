import type { Metadata } from "next";
import { MaterialsList } from "@/components/student/MaterialsList";
import { StudentShell, studentContentStart } from "@/components/student/StudentShell";
import { getCourse } from "@/lib/content/courses";
import { getMaterials, requireStudentSession } from "@/lib/content/student";
import { MotionPace, STUDENT_PACE } from "@/motion/MotionPace";

export const metadata: Metadata = {
  title: "Materiais complementares",
};

const TITLE = "Materiais complementares";

/* Lista geral de materiais de todos os cursos do aluno (hoje há um só). Os materiais pertencem ao curso
   (StudentMaterial.courseSlug) e também aparecem dentro dele, em /area-do-aluno/cursos/[slug]/materiais.
   Movimento (ordem de leitura): banner → barra de seções → aviso de vazio ou lista (ver MaterialsList). */
export default async function MaterialsPage() {
  await requireStudentSession("/area-do-aluno/materiais");
  const courseTitle = (slug: string) => getCourse(slug)?.title ?? "";

  return (
    <MotionPace pace={STUDENT_PACE}>
      <StudentShell title={TITLE} active="materiais">
        <MaterialsList
          materials={getMaterials()}
          courseTitle={courseTitle}
          emptyDelay={studentContentStart(TITLE)}
        />
      </StudentShell>
    </MotionPace>
  );
}
