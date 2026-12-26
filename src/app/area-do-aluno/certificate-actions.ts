"use server";

import { revalidatePath } from "next/cache";
import { STUDENT_HOME } from "@/lib/auth-paths";
import { getStudentSession } from "@/lib/content/student";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface CertificateNameState {
  status: "idle" | "ok" | "error";
  message: string;
}

const NAME_MIN = 3;
const NAME_MAX = 120;
const SAVE_ERROR = "Não foi possível salvar seu nome agora. Ele não foi alterado. Tente novamente em instantes.";
const SESSION_ERROR = "Sua sessão expirou. Entre de novo para salvar seu nome. Nada foi alterado.";

/* Devolve o nome limpo ou a mensagem de erro. */
function parseFullName(value: unknown): { name: string } | { error: string } {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    return { error: `Digite seu nome completo, de ${NAME_MIN} a ${NAME_MAX} caracteres.` };
  }
  if (!name.includes(" ")) return { error: "Digite nome e sobrenome." };
  if (/[\d\p{C}]/u.test(name)) return { error: "Use apenas letras no nome, sem números nem caracteres especiais." };
  return { name };
}

/* Grava profiles.full_name com o login do aluno: o RLS só deixa ele alterar a própria linha. O certificado lê esse
   nome na emissão; as páginas Aulas e Avaliações do curso são renderizadas de novo e emitem se já estiver tudo certo. */
export async function saveCertificateName(
  _previous: CertificateNameState,
  formData: FormData,
): Promise<CertificateNameState> {
  if (!isSupabaseConfigured()) return { status: "error", message: SAVE_ERROR };
  let session;
  try {
    session = await getStudentSession();
  } catch {
    return { status: "error", message: SAVE_ERROR };
  }
  if (!session) return { status: "error", message: SESSION_ERROR };

  const parsed = parseFullName(formData.get("fullName"));
  if ("error" in parsed) return { status: "error", message: parsed.error };

  if (!checkRateLimit(`certificate-name:${session.userId}`, 10, 10 * 60 * 1000).allowed) {
    return { status: "error", message: "Muitas tentativas. Aguarde alguns minutos. Seu nome não foi alterado." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.name })
    .eq("id", session.userId)
    .select("id");
  /* Zero linhas = perfil inexistente (o RLS filtra em silêncio): não é sucesso. */
  if (error || !data?.length) return { status: "error", message: SAVE_ERROR };

  revalidatePath(STUDENT_HOME, "layout");
  return { status: "ok", message: "Nome salvo. Estamos conferindo se o certificado já pode ser emitido." };
}
