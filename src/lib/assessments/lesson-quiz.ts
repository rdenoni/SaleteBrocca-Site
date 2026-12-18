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

/* O aviso fixo do quiz da aula já diz estas duas coisas; se o texto do quiz (instructions) as repetir, a tela só
   mostra o que sobra. Compara sem acento e sem maiúsculas, sentença a sentença. */
const FIXED_NOTICE_STARTS = [
  "responda sobre o que voce acabou de assistir",
  "voce pode seguir para a proxima aula sem fazer o quiz",
];

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();

/** Parágrafos das instruções do quiz de aula sem as frases que o aviso fixo já traz. */
export function lessonQuizInstructions(instructions: string): string[] {
  return instructions
    .split(/\r?\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !FIXED_NOTICE_STARTS.some((start) => plain(sentence).startsWith(start)))
        .join(" ")
        .trim(),
    )
    .filter(Boolean);
}
