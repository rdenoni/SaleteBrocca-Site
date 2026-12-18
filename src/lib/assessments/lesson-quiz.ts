/* Quiz por aula: funções puras sobre o código da aula (ex.: M01_A02), sem banco e sem "server-only". */

export const LESSON_CODE_PATTERN = /^M[0-9]{2}_A[0-9]{2}$/;

/** "M01_A02" -> "1.2" (módulo.aula, como o aluno vê). Código fora do formato volta como veio. */
export function lessonNumberLabel(code: string): string {
  if (!LESSON_CODE_PATTERN.test(code)) return code;
  return `${Number(code.slice(1, 3))}.${Number(code.slice(5, 7))}`;
}

/** Módulo e aula do catálogo para um código ("M01_A02"); undefined se o curso não tem essa aula. */
export function findLessonModule(
  course: { modules: readonly { number: number; title: string; lessons: readonly { code: string; title: string }[] }[] },
  code: string,
) {
  for (const module of course.modules) {
    const lesson = module.lessons.find((item) => item.code === code);
    if (lesson) return { module, lesson };
  }
  return undefined;
}

/** Rótulo único do quiz de aula (pendências do certificado, admin e área do aluno). */
export function lessonQuizLabel(code: string, title: string): string {
  return `Quiz da aula ${lessonNumberLabel(code)} — ${title}`;
}
