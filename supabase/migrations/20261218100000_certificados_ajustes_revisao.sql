-- Ajustes da revisão independente do sistema de certificados. NÃO aplicada: apresentar ao responsável antes.

-- 1) Apagar a conta de um admin que já revogou certificado não pode falhar: o ON DELETE SET NULL de revoked_by
--    roda como UPDATE e o trigger recusava. Passa a aceitar revoked_by virar nulo, e só isso.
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
  if old.status = 'revoked'
     and (new.status, new.revoked_at, new.revocation_reason)
         is distinct from (old.status, old.revoked_at, old.revocation_reason) then
    raise exception 'certificado revogado não pode ser alterado';
  end if;
  if old.status = 'revoked' and new.revoked_by is distinct from old.revoked_by and new.revoked_by is not null then
    raise exception 'certificado revogado não pode ser alterado';
  end if;
  return new;
end;
$$;

-- 2) A sequência do número não precisa ser tocada por quem usa a API pública.
revoke all on sequence public.certificate_number_seq from anon, authenticated;
