import { expect, test } from "@playwright/test";
import { gradeAttempt, isValidAnswers, summarizeAttempts } from "../src/lib/assessments/grading";
import {
  findLessonModule,
  lessonQuizInstructions,
  LESSON_CODE_PATTERN,
  lessonNumberLabel,
  lessonQuizLabel,
} from "../src/lib/assessments/lesson-quiz";
import { getCourse } from "../src/lib/content/courses";

/* Correção das avaliações. Lógica pura (sem navegador): roda uma vez, no projeto "desktop". */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "lógica pura: basta rodar uma vez");
});

const options = [
  { id: "a", text: "A" },
  { id: "b", text: "B" },
];
const questions = ["q1", "q2", "q3"].map((id) => ({ id, options, correct_option_id: "a" }));
const allCorrect = { q1: "a", q2: "a", q3: "a" };

test.describe("gradeAttempt", () => {
  test("todas certas", () => {
    expect(gradeAttempt(questions, allCorrect, 70)).toEqual({
      correctCount: 3,
      questionCount: 3,
      scorePercent: 100,
      passed: true,
    });
  });

  test("parcial, com a nota arredondada em duas casas", () => {
    expect(gradeAttempt(questions, { ...allCorrect, q3: "b" }, 70)).toEqual({
      correctCount: 2,
      questionCount: 3,
      scorePercent: 66.67,
      passed: false,
    });
  });

  test("nota igual à mínima aprova", () => {
    const ten = Array.from({ length: 10 }, (_, index) => ({ id: `n${index}`, options, correct_option_id: "a" }));
    const answers = Object.fromEntries(ten.map((question, index) => [question.id, index < 7 ? "a" : "b"]));
    expect(gradeAttempt(ten, answers, 70)).toMatchObject({ scorePercent: 70, passed: true });
  });
});

test.describe("isValidAnswers", () => {
  test("aceita uma resposta por pergunta", () => {
    expect(isValidAnswers(questions, allCorrect)).toBe(true);
  });

  test("recusa o que não responde exatamente as perguntas com as alternativas delas", () => {
    for (const answers of [
      { q1: "a", q2: "a" },
      { ...allCorrect, q3: "z" },
      { ...allCorrect, q4: "a" },
      { q1: "a", q2: "a", outra: "a" },
      { ...allCorrect, q3: 1 },
      null,
      ["a", "a", "a"],
    ]) {
      expect(isValidAnswers(questions, answers), JSON.stringify(answers)).toBe(false);
    }
  });

  test("avaliação sem perguntas não aceita envio", () => {
    expect(isValidAnswers([], {})).toBe(false);
  });
});

test.describe("summarizeAttempts", () => {
  test("melhor nota, aprovação e tentativas restantes", () => {
    const attempts = [
      { score_percent: 80, passed: true },
      { score_percent: 33.33, passed: false },
    ];
    expect(summarizeAttempts(attempts, 3)).toEqual({ attemptsUsed: 2, bestScore: 80, passed: true, attemptsLeft: 1 });
    expect(summarizeAttempts(attempts, 1).attemptsLeft).toBe(0);
    expect(summarizeAttempts([], null)).toEqual({ attemptsUsed: 0, bestScore: null, passed: false, attemptsLeft: null });
  });
});

test.describe("quiz por aula", () => {
  test("rótulo da aula: módulo.aula, como o aluno vê", () => {
    expect(lessonNumberLabel("M01_A02")).toBe("1.2");
    expect(lessonNumberLabel("M00_A01")).toBe("0.1");
    expect(lessonNumberLabel("M02_A08")).toBe("2.8");
    expect(lessonQuizLabel("M01_A02", "Transtornos específicos")).toBe("Quiz da aula 1.2 — Transtornos específicos");
  });

  test("toda aula do catálogo tem código válido e o rótulo bate com a posição no módulo", () => {
    const course = getCourse("dificuldades-na-aprendizagem")!;
    const lessons = course.modules.flatMap((courseModule) =>
      courseModule.lessons.map((lesson, index) => ({ lesson, courseModule, position: index + 1 })),
    );
    expect(lessons).toHaveLength(21);
    for (const { lesson, courseModule, position } of lessons) {
      expect(LESSON_CODE_PATTERN.test(lesson.code), lesson.code).toBe(true);
      expect(lessonNumberLabel(lesson.code), lesson.code).toBe(`${courseModule.number}.${position}`);
      expect(findLessonModule(course, lesson.code)?.module.number).toBe(courseModule.number);
    }
  });

  test("instruções do quiz não repetem o aviso fixo da aula", () => {
    const notice =
      "Responda sobre o que você acabou de assistir. Você pode seguir para a próxima aula sem fazer o quiz, mas ele é necessário para receber o certificado.";
    expect(lessonQuizInstructions(notice)).toEqual([]);
    expect(lessonQuizInstructions("RESPONDA SOBRE O QUE VOCE ACABOU DE ASSISTIR!")).toEqual([]);
    expect(lessonQuizInstructions("")).toEqual([]);
    /* O que é específico do quiz continua. */
    expect(lessonQuizInstructions(`${notice} Leia cada alternativa com calma.\n\nConsidere o caso da aula.`)).toEqual([
      "Leia cada alternativa com calma.",
      "Considere o caso da aula.",
    ]);
  });

  test("código fora do catálogo ou do formato não é aceito", () => {
    const course = getCourse("dificuldades-na-aprendizagem")!;
    for (const code of ["M09_A01", "M01_A99", "m01_a01", "M1_A1", "", "M01_A01 "]) {
      expect(findLessonModule(course, code), code).toBeUndefined();
    }
    expect(LESSON_CODE_PATTERN.test("M01_A01\n")).toBe(false);
  });
});
