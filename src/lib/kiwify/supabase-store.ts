import "server-only";

import { CONFIRM_PATH, SET_PASSWORD_PATH } from "@/lib/auth-paths";
import { revokeActiveCertificateForEnrollmentLoss } from "@/lib/certificates/revoke";
import { getCourse } from "@/lib/content/courses";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { absoluteUrl } from "@/lib/site-url";
import type { Database, Json } from "@/types/database";
import { classifyExistingEvent, type ClaimResult, type KiwifyStore } from "./handler";
import { accessExpiresAt } from "./access";
import type { EnrollmentRevokeStatus } from "./decide";

/* Postgres: violação de unique. */
const UNIQUE_VIOLATION = "23505";
const INVITE_REDIRECT_PATH = `${CONFIRM_PATH}?next=${SET_PASSWORD_PATH}`;

const TRANSACTION_PLATFORM = "kiwify";
type TransactionUpdate = Database["public"]["Tables"]["transactions"]["Update"];

function isExistingUserError(error: { code?: string }): boolean {
  return error.code === "email_exists" || error.code === "user_already_exists";
}

/* Quem perdeu a matrícula perde o certificado. A chamada nunca lança: o webhook segue o trabalho dele. */
async function revokeCertificates(
  rows: ReadonlyArray<{ user_id: string | null; course_slug: string }> | null,
  status: EnrollmentRevokeStatus,
): Promise<void> {
  const reason =
    status === "chargeback" ? "Compra estornada (chargeback) na Kiwify" : "Matrícula reembolsada pela Kiwify";
  for (const row of rows ?? []) {
    if (row.user_id) await revokeActiveCertificateForEnrollmentLoss(row.user_id, row.course_slug, reason);
  }
}

/** Store real da Kiwify (service role: ignora RLS). Chamar dentro da requisição, nunca no escopo do módulo. */
export function createSupabaseKiwifyStore(): KiwifyStore {
  const db = createSupabaseAdminClient();

  return {
    async claimEvent({ orderId, eventType, orderStatus, payload }): Promise<ClaimResult> {
      const { error } = await db.from("kiwify_events").insert({
        order_id: orderId,
        event_type: eventType,
        order_status: orderStatus,
        payload: payload as Json,
      });
      if (!error) return "new";
      if (error.code !== UNIQUE_VIOLATION) throw error;

      const { data: existing, error: readError } = await db
        .from("kiwify_events")
        .select("processed_at, error, received_at")
        .eq("order_id", orderId)
        .eq("event_type", eventType)
        .maybeSingle();
      if (readError) throw readError;
      /* A linha existia há um instante e sumiu: não dá para afirmar que foi processada. */
      if (!existing) return "in_flight";

      const verdict = classifyExistingEvent(
        { processedAt: existing.processed_at, error: existing.error, receivedAt: existing.received_at },
        Date.now(),
      );
      if (verdict !== "retry") return verdict;

      /* Reserva atômica da nova tentativa: só uma requisição concorrente encontra a linha ainda como a leu. */
      const { data: claimed, error: claimError } = await db
        .from("kiwify_events")
        .update({ error: null, received_at: new Date().toISOString() })
        .eq("order_id", orderId)
        .eq("event_type", eventType)
        .eq("received_at", existing.received_at)
        .is("processed_at", null)
        .select("id");
      if (claimError) throw claimError;
      /* Nenhuma linha atualizada: outra requisição reassumiu (ou concluiu) o evento no meio tempo. */
      return claimed && claimed.length > 0 ? "retry" : "in_flight";
    },

    async grantEnrollment({ email, courseSlug, orderId, productId }) {
      const { error } = await db.from("enrollments").upsert(
        {
          email,
          course_slug: courseSlug,
          status: "active",
          source: "kiwify",
          order_id: orderId,
          product_id: productId,
          expires_at: accessExpiresAt(getCourse(courseSlug)?.kiwify.accessMonths, new Date()),
        },
        { onConflict: "source,order_id,course_slug", ignoreDuplicates: true },
      );
      if (error) throw error;
    },

    async revokeEnrollment({ orderId, courseSlug, status, email, productId }) {
      if (courseSlug && email) {
        /* Um único upsert que ATUALIZA o status: a revogação vence uma aprovação concorrente ou atrasada (a aprovação
           usa ignoreDuplicates e nunca desfaz a revogação). Sem linha ainda, registra a matrícula já revogada. */
        const { data, error } = await db
          .from("enrollments")
          .upsert(
            { email, course_slug: courseSlug, status, source: "kiwify", order_id: orderId, product_id: productId },
            { onConflict: "source,order_id,course_slug" },
          )
          .select("id, user_id, course_slug");
        if (error) throw error;
        await revokeCertificates(data, status);
        return data?.length ?? 0;
      }

      /* Sem e-mail ou sem curso no payload: só dá para atualizar o que já existe (todas as matrículas do pedido,
         ou as do curso quando só o e-mail falta). */
      let update = db.from("enrollments").update({ status }).eq("source", "kiwify").eq("order_id", orderId);
      if (courseSlug) update = update.eq("course_slug", courseSlug);
      const { data, error } = await update.select("id, user_id, course_slug");
      if (error) throw error;
      await revokeCertificates(data, status);
      return data?.length ?? 0;
    },

    async recordTransaction(input) {
      /* Só os campos que vieram: no conflito o upsert não toca nas colunas ausentes (um reembolso sem valores não zera o
         bruto/líquido da venda); na inserção elas assumem o default da tabela. */
      const fields: TransactionUpdate = { status: input.status };
      if (input.refundReason) fields.refund_reason = input.refundReason;
      if (input.customerName) fields.customer_name = input.customerName;
      if (input.productName) fields.product_name = input.productName;
      if (input.courseSlug) fields.course_slug = input.courseSlug;
      if (input.grossCents !== null) fields.gross_amount_cents = input.grossCents;
      if (input.feeCents !== null) fields.fee_amount_cents = input.feeCents;
      if (input.netCents !== null) fields.net_amount_cents = input.netCents;
      if (input.occurredAt) fields.occurred_at = input.occurredAt;

      if (!input.email) {
        /* customer_email é obrigatório: sem e-mail só dá para atualizar uma transação que já existe. */
        const { data, error } = await db
          .from("transactions")
          .update(fields)
          .eq("platform", TRANSACTION_PLATFORM)
          .eq("order_id", input.orderId)
          .select("id");
        if (error) throw error;
        if (!data?.length) console.warn(`kiwify: reembolso/chargeback sem e-mail não achou a transação, pedido ${input.orderId}`);
        return;
      }

      const { error } = await db.from("transactions").upsert(
        { ...fields, status: input.status, platform: TRANSACTION_PLATFORM, order_id: input.orderId, customer_email: input.email },
        /* Aprovação (reenvio ou atrasada) nunca desfaz reembolso/chargeback; estes sempre atualizam. */
        { onConflict: "platform,order_id", ignoreDuplicates: input.status === "paid" },
      );
      if (error) throw error;
    },

    async markLeadConverted(email, name, userId) {
      /* `eq` literal (sem curingas do ilike): todo lead entra com e-mail em minúsculas (API, painel e este webhook);
         `email` aqui já vem em minúsculas do payload. */
      const { data: updated, error: updateError } = await db
        .from("leads")
        .update({ status: "converted", ...(userId ? { converted_user_id: userId } : {}) })
        .eq("email", email)
        .neq("status", "converted")
        .select("id");
      if (updateError) throw updateError;
      if (updated && updated.length > 0) return;

      /* Nenhum lead mudou: ou já estava convertido, ou nunca existiu um com este e-mail. */
      const { data: existing, error: readError } = await db
        .from("leads")
        .select("id")
        .eq("email", email)
        .limit(1);
      if (readError) throw readError;
      if (existing && existing.length > 0) return;

      /* shortcut: leads não tem unique no e-mail; dois webhooks simultâneos do mesmo e-mail novo podem criar duas linhas.
         Aceitável (o CRM lista as duas); trocar por índice único em lower(email) se virar problema. */
      const { error: insertError } = await db.from("leads").insert({
        name: name ?? email,
        email,
        source: "checkout",
        status: "converted",
        ...(userId ? { converted_user_id: userId } : {}),
      });
      if (insertError) throw insertError;
    },

    async inviteStudent(email) {
      const { error } = await db.auth.admin.inviteUserByEmail(email, {
        redirectTo: absoluteUrl(INVITE_REDIRECT_PATH),
      });
      /* Conta já existente: nada a fazer, o gatilho do banco liga a matrícula pelo e-mail. */
      if (error && !isExistingUserError(error)) throw error;
    },

    async markProcessed(orderId, eventType) {
      const { error } = await db
        .from("kiwify_events")
        .update({ processed_at: new Date().toISOString(), error: null })
        .eq("order_id", orderId)
        .eq("event_type", eventType);
      if (error) throw error;
    },

    async markFailed(orderId, eventType, message) {
      const { error } = await db
        .from("kiwify_events")
        .update({ error: message })
        .eq("order_id", orderId)
        .eq("event_type", eventType);
      if (error) throw error;
    },
  };
}
