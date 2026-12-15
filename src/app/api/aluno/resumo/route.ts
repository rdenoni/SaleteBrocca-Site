import { NextResponse } from "next/server";
import { ACCOUNT_PATH } from "@/lib/auth-paths";
import { getEnrolledCourses, getEnrollments, getStudentSession, isDemoMode } from "@/lib/content/student";
import { formatGreetingName, initialsOf, type StudentNotification, type StudentSummary } from "@/lib/student-summary";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/* Dados por aluno: nunca podem ficar em cache de CDN nem do navegador. */
export const dynamic = "force-dynamic";
const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" } as const;

const SUPPORT_PATH = "/area-do-aluno/suporte";
const FALLBACK_NAME = "Minha conta";
const MAX_NOTIFICATIONS = 10;

/* Respostas da equipe: mensagens `sender_type = 'admin'` dos chamados do aluno (RLS do próprio aluno, sem cliente admin).
   Falha aqui não derruba o cabeçalho: o aluno só fica sem esses avisos. */
async function supportReplies(userId: string): Promise<StudentNotification[]> {
  const supabase = await createSupabaseServerClient();
  const { data: tickets, error: ticketsError } = await supabase
    .from("support_tickets")
    .select("id, ticket_number")
    .eq("user_id", userId);
  if (ticketsError || !tickets?.length) {
    if (ticketsError) console.error(`Falha ao carregar os chamados: ${ticketsError.message}`);
    return [];
  }
  const numberById = new Map(tickets.map((ticket) => [ticket.id, ticket.ticket_number]));
  const { data: messages, error } = await supabase
    .from("support_messages")
    .select("id, ticket_id, created_at")
    .in("ticket_id", [...numberById.keys()])
    .eq("sender_type", "admin")
    .order("created_at", { ascending: false })
    .limit(MAX_NOTIFICATIONS);
  if (error) {
    console.error(`Falha ao carregar as respostas do suporte: ${error.message}`);
    return [];
  }
  return messages.map((message) => ({
    id: `support-${message.id}`,
    kind: "support",
    title: `A equipe respondeu seu chamado #${numberById.get(message.ticket_id)}`,
    href: SUPPORT_PATH,
    at: message.created_at,
  }));
}

/* Compras: matrículas ativas, uma por curso (a mais recente; `getEnrollments` já vem da mais nova para a mais antiga).
   Reembolsos ficam de fora de propósito: só haveria `updated_at`, que o banco também muda por outros motivos, e
   uma data inventada não pode aparecer. */
async function purchases(): Promise<StudentNotification[]> {
  const enrollments = await getEnrollments();
  const latestPerCourse = new Map<string, StudentNotification>();
  for (const item of enrollments) {
    if (item.status !== "active" || latestPerCourse.has(item.courseSlug)) continue;
    latestPerCourse.set(item.courseSlug, {
      id: `purchase-${item.courseSlug}`,
      kind: "purchase",
      title: `Compra confirmada: ${item.courseTitle}`,
      href: ACCOUNT_PATH,
      at: item.createdAt,
    });
  }
  return [...latestPerCourse.values()];
}

export async function GET() {
  const session = isDemoMode() ? null : await getStudentSession();
  if (!session) return NextResponse.json({}, { status: 401, headers: PRIVATE_NO_STORE });

  try {
    const [courses, replies, bought] = await Promise.all([
      getEnrolledCourses(),
      supportReplies(session.userId),
      purchases(),
    ]);
    const name = session.name || formatGreetingName(undefined, session.email) || FALLBACK_NAME;
    const notifications = [...replies, ...bought]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, MAX_NOTIFICATIONS);
    const summary: StudentSummary = {
      name,
      initials: initialsOf(name),
      email: session.email,
      courseCount: courses.length,
      courseSlugs: courses.map((course) => course.slug),
      notifications,
    };
    return NextResponse.json(summary, { headers: PRIVATE_NO_STORE });
  } catch (error) {
    console.error(`Falha ao montar o resumo do aluno: ${error instanceof Error ? error.message : "erro desconhecido"}`);
    return NextResponse.json({}, { status: 500, headers: PRIVATE_NO_STORE });
  }
}
