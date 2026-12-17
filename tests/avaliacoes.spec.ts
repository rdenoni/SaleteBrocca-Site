import { expect, test } from "@playwright/test";
import { gradeAttempt, isValidAnswers, summarizeAttempts } from "../src/lib/assessments/grading";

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
