-- Aplicar ANTES de publicar o código que usa estas colunas. Só acrescenta; o código antigo continua funcionando.

-- Registro do aceite da política de privacidade nos formulários (nulo: registro anterior ou que não vem de formulário).
alter table public.leads
  add column if not exists consent_at timestamptz,
  add column if not exists consent_version text;

-- Sessão do Supabase Auth de cada linha, para o painel poder encerrá-la de verdade.
alter table public.user_sessions
  add column if not exists auth_session_id uuid;
create index if not exists user_sessions_auth_session_idx on public.user_sessions (auth_session_id);

-- Encerra as sessões de um usuário (uma só, se informada). Os refresh tokens caem em cascata.
create or replace function public.revoke_auth_sessions(p_user_id uuid, p_session_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from auth.sessions s
  where s.user_id = p_user_id
    and (p_session_id is null or s.id = p_session_id);
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.revoke_auth_sessions(uuid, uuid) from public, anon, authenticated;
grant execute on function public.revoke_auth_sessions(uuid, uuid) to service_role;
