"use server";

import { revalidatePath } from "next/cache";
import { gradeAttempt, isUuid, isValidAnswers, summarizeAttempts } from "@/lib/assessments/grading";
import { ensureCertificateQuietly } from "@/lib/certificates/issue";
import { getStudentSession } from "@/lib/content/student";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AttemptResult {
  correctCount: number;
  questionCount: number;
  scorePercent: number;
  passed: boolean;
  /** null = ilimitadas. */
  attemptsLeft: number | null;
}

export interface AssessmentActionResult {
  ok: boolean;
  /** Mensagem em português para mostrar ao aluno quando `ok` é falso. */
  error?: string;
  result?: AttemptResult;
}

const SEND_ERROR = "Não foi possível enviar as respostas. Sua tentativa não foi registrada. Tente novamente.";
const SESSION_ERROR = "Sua sessão expirou. Entre de novo para enviar as respostas.";
const UNAVAILABLE_ERROR = "Esta avaliação não está disponível para você.";
const ANSWERS_ERROR = "Responda todas as perguntas. Se a avaliação mudou, recarregue a página.";

/* Corrige no servidor. O cliente do aluno prova que a avaliação está publicada e a matrícula ativa (RLS); só então o
   cliente de serviço lê o gabarito, conta as tentativas e grava. Nada do gabarito volta para o navegador. */
export async function submitAssessmentAttempt(
  assessmentId: string,
  answers: Record<string, string>,
): Promise<AssessmentActionResult> {
  if (!isSupabaseConfigured()) return { ok: false, error: SEND_ERROR };
  if (!isUuid(assessmentId)) return { ok: false, error: UNAVAILABLE_ERROR };

  const session = await getStudentSession();
  if (!session) return { ok: false, error: SESSION_ERROR };

  if (!checkRateLimit(`assessment-attempt:${session.userId}`, 10, 60_000).allowed) {
    return { ok: false, error: "Muitos envios em pouco tempo. Aguarde um minuto e tente novamente." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: assessment, error: assessmentError } = await supabase
      .from("assessments")
      .select("id, course_slug, passing_score_percent, max_attempts")
      .eq("id", assessmentId)
      .maybeSingle();
    if (assessmentError) throw new Error(assessmentError.message);
    if (!assessment) return { ok: false, error: UNAVAILABLE_ERROR };

    const admin = createSupabaseAdminClient();
    const [questions, attempts] = await Promise.all([
      admin.from("assessment_questions").select("id, options, correct_option_id").eq("assessment_id", assessment.id),
      admin
        .from("assessment_attempts")
        .select("score_percent, passed")
        .eq("user_id", session.userId)
        .eq("assessment_id", assessment.id),
    ]);
    if (questions.error) throw new Error(questions.error.message);
    if (attempts.error) throw new Error(attempts.error.message);

    /* shortcut: conta e depois grava; dois envios simultâneos podem passar do máximo. Se isso importar, mover a
       contagem para uma função no banco que trave e insira na mesma transação. */
    const previous = summarizeAttempts(attempts.data, assessment.max_attempts);
    if (previous.passed) return { ok: false, error: "Esta avaliação já foi aprovada. Não há novas tentativas." };
    if (previous.attemptsLeft === 0) return { ok: false, error: "Você já usou todas as tentativas desta avaliação." };
    if (!isValidAnswers(questions.data, answers)) return { ok: false, error: ANSWERS_ERROR };

    const grade = gradeAttempt(questions.data, answers, assessment.passing_score_percent);
    const { error: insertError } = await admin.from("assessment_attempts").insert({
      user_id: session.userId,
      assessment_id: assessment.id,
      answers,
      correct_count: grade.correctCount,
      question_count: grade.questionCount,
      score_percent: grade.scorePercent,
      passed: grade.passed,
    });
    if (insertError) throw new Error(insertError.message);

    /* Aprovada: emite o certificado se isso completar os requisitos (nunca atrapalha o resultado da tentativa). */
    if (grade.passed) await ensureCertificateQuietly(session.userId, assessment.course_slug);

    /* "layout": atualiza também a página da aula (quiz por aula) e a lista de avaliações do curso. */
    revalidatePath(`/area-do-aluno/cursos/${assessment.course_slug}`, "layout");
    return {
      ok: true,
      result: {
        correctCount: grade.correctCount,
        questionCount: grade.questionCount,
        scorePercent: grade.scorePercent,
        passed: grade.passed,
        attemptsLeft: previous.attemptsLeft === null ? null : previous.attemptsLeft - 1,
      },
    };
  } catch (error) {
    console.error(`Falha ao corrigir a avaliação: ${error instanceof Error ? error.message : error}`);
    return { ok: false, error: SEND_ERROR };
  }
}
