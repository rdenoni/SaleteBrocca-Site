/* Áreas que só administradores abrem. Sem dependências de servidor: usado pelo proxy, pelo login e pelo layout. */

export const DASHBOARD_HOME = "/dashboard";
const ADMIN_HOME = "/admin";
const LOGIN_PATH = "/admin/login";

function isUnder(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

export function isAdminAreaPath(pathname: string): boolean {
  return isUnder(pathname, ADMIN_HOME) || isUnder(pathname, DASHBOARD_HOME);
}

/** Destino depois do login: só telas do /admin e do /dashboard deste site; o resto volta para /admin. */
export function safeAdminNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return ADMIN_HOME;
  let url: URL;
  try {
    url = new URL(value, "http://localhost");
  } catch {
    return ADMIN_HOME;
  }
  if (url.origin !== "http://localhost" || !isAdminAreaPath(url.pathname) || isUnder(url.pathname, LOGIN_PATH)) {
    return ADMIN_HOME;
  }
  return `${url.pathname}${url.search}`;
}
