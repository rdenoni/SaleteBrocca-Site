-- Sessão encerrada: o token de acesso já emitido deixa de valer na API de dados e no Storage, sem esperar vencer.
--
-- Para desfazer:
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';
--   drop policy if exists "sessao encerrada nao acessa arquivos" on storage.objects;

-- Só o papel `authenticated` é conferido; `anon` e `service_role` não têm sessão.
create or replace function public.session_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (auth.jwt() ->> 'role') is distinct from 'authenticated' then true
    else exists (
      select 1 from auth.sessions s
      where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
        and s.user_id = auth.uid()
    )
  end
$$;

create or replace function public.reject_ended_session()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.session_is_active() then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', 'session_ended', 'message', 'Sessão encerrada.')::text,
      detail = json_build_object('status', 401)::text;
  end if;
end
$$;

grant execute on function public.session_is_active() to anon, authenticated, service_role;
grant execute on function public.reject_ended_session() to anon, authenticated, service_role;

drop policy if exists "sessao encerrada nao acessa arquivos" on storage.objects;
create policy "sessao encerrada nao acessa arquivos" on storage.objects
  as restrictive for all to authenticated
  using ((select public.session_is_active()))
  with check ((select public.session_is_active()));

alter role authenticator set pgrst.db_pre_request = 'public.reject_ended_session';
notify pgrst, 'reload config';
