-- Certificados de conclusão. Regras:
--   * Só o servidor (service role) emite e revoga. O aluno lê só os próprios certificados, sem nota e sem hash.
--   * Anônimos não leem a tabela: a validação pública passa pelo servidor.
--   * Um certificado ativo por aluno e curso (índice único parcial). Reemissão = revogar + emitir outro.
--   * Snapshots, número, hash e PDF são imutáveis; revogado não volta a emitido; nada é apagado.

create sequence if not exists public.certificate_number_seq;

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  course_slug text not null check (course_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  certificate_number text not null unique,
  verification_token_hash text not null unique check (verification_token_hash ~ '^[0-9a-f]{64}$'),
  workload_minutes integer not null check (workload_minutes > 0),
  final_score numeric(5, 2) check (final_score between 0 and 100),
  status text not null default 'issued' check (status in ('issued', 'revoked')),
  issued_at timestamptz not null default now(),
  pdf_storage_path text not null,
  student_name_snapshot text not null check (btrim(student_name_snapshot) <> ''),
  course_title_snapshot text not null check (btrim(course_title_snapshot) <> ''),
  course_content_snapshot text not null,
  instructor_name_snapshot text not null check (btrim(instructor_name_snapshot) <> ''),
  replaces_certificate_id uuid references public.certificates (id),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  revocation_reason text,
  constraint certificates_revocation_consistent check (
    (status = 'issued' and revoked_at is null and revocation_reason is null)
    or (status = 'revoked' and revoked_at is not null and btrim(coalesce(revocation_reason, '')) <> '')
  )
);

comment on table public.certificates is
  'Certificados de conclusão. Emitidos e revogados só pelo servidor; dados do certificado congelados na emissão.';

create unique index certificates_one_issued_per_course
  on public.certificates (user_id, course_slug) where status = 'issued';
create index certificates_user_id_idx on public.certificates (user_id);
create index certificates_issued_at_idx on public.certificates (issued_at desc);

-- Imutabilidade: só a revogação (issued -> revoked) e o user_id virando nulo (conta apagada) são aceitos.
create or replace function private.certificates_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.course_slug, new.certificate_number, new.verification_token_hash, new.workload_minutes,
      new.final_score, new.issued_at, new.pdf_storage_path, new.student_name_snapshot, new.course_title_snapshot,
      new.course_content_snapshot, new.instructor_name_snapshot, new.replaces_certificate_id)
     is distinct from
     (old.id, old.course_slug, old.certificate_number, old.verification_token_hash, old.workload_minutes,
      old.final_score, old.issued_at, old.pdf_storage_path, old.student_name_snapshot, old.course_title_snapshot,
      old.course_content_snapshot, old.instructor_name_snapshot, old.replaces_certificate_id) then
    raise exception 'certificado emitido não pode ser alterado';
  end if;
  if new.user_id is distinct from old.user_id and new.user_id is not null then
    raise exception 'certificado não muda de dono';
  end if;
  if old.status = 'revoked' and (new.status, new.revoked_at, new.revoked_by, new.revocation_reason)
     is distinct from (old.status, old.revoked_at, old.revoked_by, old.revocation_reason) then
    raise exception 'certificado revogado não pode ser alterado';
  end if;
  return new;
end;
$$;

create trigger certificates_guard_update
  before update on public.certificates
  for each row execute function private.certificates_guard_update();

create or replace function private.forbid_certificate_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'certificados não são apagados; use a revogação';
end;
$$;

create trigger certificates_forbid_delete
  before delete on public.certificates
  for each row execute function private.forbid_certificate_delete();

-- Número do certificado: reservado antes de gerar o PDF (falhas deixam lacunas, o que é aceitável).
create or replace function public.reserve_certificate_number()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select nextval('public.certificate_number_seq');
$$;

revoke all on function public.reserve_certificate_number() from public, anon, authenticated;
grant execute on function public.reserve_certificate_number() to service_role;

-- RLS e permissões -----------------------------------------------------------------------------------------------
alter table public.certificates enable row level security;

create policy "aluno lê os próprios certificados"
  on public.certificates for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.certificates from anon, authenticated;
-- Sem final_score, verification_token_hash, pdf_storage_path e dados da revogação para o aluno.
grant select (id, course_slug, certificate_number, status, issued_at, workload_minutes, student_name_snapshot,
              course_title_snapshot, revoked_at)
  on public.certificates to authenticated;
grant select, insert, update on public.certificates to service_role;
grant usage on sequence public.certificate_number_seq to service_role;

-- Bucket privado dos PDFs. Sem políticas para anon/authenticated: só o servidor grava e assina URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificados', 'certificados', false, 2097152, array['application/pdf'])
on conflict (id) do nothing;

-- Configuração oficial do curso: emissão desligada e carga horária vazia até a confirmação.
insert into public.site_settings (key, value)
values (
  'certificado_dificuldades_na_aprendizagem',
  jsonb_build_object(
    'enabled', false,
    'workload_minutes', null,
    'number_prefix', 'SB-DA',
    'instructor_name', 'Maria Salete Brocca Denoni',
    'content_summary', null,
    'min_score_percent', null,
    'required_assessments', '[]'::jsonb
  )
)
on conflict (key) do nothing;
