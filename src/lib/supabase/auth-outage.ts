import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";

/** Auth fora do ar (rede ou 5xx): não dá para saber se há login, então não vale como "saiu". */
export function isAuthOutage(error: AuthError | null): boolean {
  return error !== null && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500);
}
