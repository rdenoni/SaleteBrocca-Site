import { NextResponse } from "next/server";
import { buildPersonalDataExport, exportFilename } from "@/app/area-do-aluno/conta/meus-dados";
import { getStudentSession, isDemoMode } from "@/lib/content/student";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/* Dados pessoais de um aluno: nunca em cache de CDN nem do navegador. */
export const dynamic = "force-dynamic";
const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" } as const;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

function failure(message: string, status: number, extra: Record<string, string> = {}) {
  return NextResponse.json({ error: message }, { status, headers: { ...PRIVATE_NO_STORE, ...extra } });
}

/* Lança no primeiro erro: um arquivo parcial seria passado como "todos os meus dados". */
function rowsOf<T>(label: string, result: { data: T[] | null; error: { message: string } | null }): T[] {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data ?? [];
}

export async function GET() {
  const session = isDemoMode() ? null : await getStudentSession();
  if (!session) return failure("Entre na sua conta para baixar seus dados.", 401);

  const limit = checkRateLimit(`meus-dados:${session.userId}`, RATE_LIMIT, RATE_WINDOW_MS);
  if (!limit.allowed) {
    return failure("Você já baixou seus dados várias vezes agora há pouco. Tente de novo em alguns minutos.", 429, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const email = (session.email ?? "").trim().toLowerCase();
  const userId = session.userId;
  try {
    /* Com o login do aluno (RLS: só as linhas dele). */
    const supabase = await createSupabaseServerClient();
    const [profile, enrollments, progress, notes, tickets, sessions, authUser, certificates, attempts] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("enrollments").select("*").eq("user_id", userId),
      supabase.from("lesson_progress").select("*").eq("user_id", userId),
      supabase.from("lesson_notes").select("*").eq("user_id", userId),
      supabase.from("support_tickets").select("*").eq("user_id", userId),
      supabase.from("user_sessions").select("*").eq("user_id", userId),
      supabase.auth.getUser(),
      /* Sem filtro por user_id: o aluno não tem grant nessa coluna (nem em `*`); o RLS já limita às linhas dele. */
      supabase
        .from("certificates")
        .select("id, course_slug, certificate_number, status, issued_at, workload_minutes, student_name_snapshot, course_title_snapshot, revoked_at"),
      supabase
        .from("assessment_attempts")
        .select("id, assessment_id, answers, correct_count, question_count, score_percent, passed, submitted_at"),
    ]);
    if (profile.error) throw new Error(`profiles: ${profile.error.message}`);
    const ticketRows = rowsOf("support_tickets", tickets);
    const messages = ticketRows.length
      ? rowsOf("support_messages", await supabase.from("support_messages").select("*").in("ticket_id", ticketRows.map((t) => t.id)))
      : [];

    /* Só o administrador lê estas duas tabelas (RLS): cliente admin, sempre filtrado pelo id/e-mail da sessão. */
    const admin = createSupabaseAdminClient();
    /* Por e-mail só com o e-mail confirmado: quem se cadastra com o e-mail de outra pessoa, sem confirmar, não pode
       ler as compras e os contatos dela. Sem confirmação, só a busca por user_id. */
    if (authUser.error) throw new Error(`auth: ${authUser.error.message}`);
    const emailConfirmed = Boolean(authUser.data.user?.email_confirmed_at) && authUser.data.user?.id === userId;
    const [byUser, byEmail, leads] = await Promise.all([
      admin.from("transactions").select("*").eq("user_id", userId),
      email && emailConfirmed ? admin.from("transactions").select("*").eq("customer_email", email) : Promise.resolve({ data: [], error: null }),
      email && emailConfirmed ? admin.from("leads").select("*").ilike("email", email) : Promise.resolve({ data: [], error: null }),
    ]);

    const now = new Date();
    const payload = buildPersonalDataExport(
      email,
      {
        profile: profile.data,
        enrollments: rowsOf("enrollments", enrollments),
        lessonProgress: rowsOf("lesson_progress", progress),
        lessonNotes: rowsOf("lesson_notes", notes),
        certificates: rowsOf("certificates", certificates),
        assessmentAttempts: rowsOf("assessment_attempts", attempts),
        transactions: [rowsOf("transactions", byUser), rowsOf("transactions", byEmail)],
        leads: rowsOf("leads", leads),
        supportTickets: ticketRows,
        supportMessages: messages,
        sessions: rowsOf("user_sessions", sessions),
      },
      now,
    );

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        ...PRIVATE_NO_STORE,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFilename(now)}"`,
      },
    });
  } catch (error) {
    console.error(`Falha ao montar os dados do aluno: ${error instanceof Error ? error.message : "erro desconhecido"}`);
    return failure("Não foi possível reunir seus dados agora. Tente novamente em instantes.", 500);
  }
}
