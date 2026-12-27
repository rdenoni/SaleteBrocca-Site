/* Confere o repositório antes do envio: o backup só vai para um repositório que exista, que o token alcance e que
   seja privado. Devolve a mensagem do problema, ou null. */
export async function backupRepoProblem(repo: string, token: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo)) {
    return `GITHUB_BACKUP_REPO deve ter o formato dono/repositorio (está "${repo.slice(0, 80)}").`;
  }

  const res = await fetcher(`https://api.github.com/repos/${repo}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  if (res.status === 404) {
    return `Repositório ${repo} não encontrado, ou o token não tem acesso a ele. Crie o repositório privado e inclua-o no token (Contents: Read and write).`;
  }
  if (res.status === 401) return "O GitHub recusou o token (inválido ou vencido). Gere um novo em GITHUB_BACKUP_TOKEN.";
  if (!res.ok) return `GitHub API retornou ${res.status} ao conferir o repositório ${repo}.`;

  const data = (await res.json()) as { private?: unknown };
  if (data.private !== true) return `O repositório ${repo} não é privado. Nada foi enviado.`;
  return null;
}
