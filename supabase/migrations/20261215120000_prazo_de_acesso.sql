-- Prazo de acesso aos cursos (2 anos para "Dificuldades na Aprendizagem", decidido em 15/12/2026).
-- O webhook da Kiwify grava enrollments.expires_at na compra; expires_at nulo continua sem prazo (matrículas manuais).
-- As regras de RLS que liberavam o curso só pelo status passam a conferir também o prazo, igual ao servidor
-- (enrollmentGrantsAccess em src/lib/content/student.ts).

alter policy "aluno marca aula de curso com matrícula ativa"
  on public.lesson_progress
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.enrollments e
      where e.user_id = (select auth.uid())
        and e.course_slug = lesson_progress.course_slug
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
  );

alter policy "aluno com matrícula ativa lê os vídeos do curso"
  on public.lesson_videos
  using (
    exists (
      select 1
      from public.enrollments e
      where e.user_id = (select auth.uid())
        and e.course_slug = lesson_videos.course_slug
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
  );

alter policy "materiais: aluno com matrícula ativa lê os arquivos do curso"
  on storage.objects
  using (
    bucket_id = 'materiais'
    and exists (
      select 1
      from public.enrollments e
      where e.user_id = (select auth.uid())
        and e.course_slug = (storage.foldername(objects.name))[1]
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
  );

alter policy "aluno cria anotação em curso com matrícula ativa"
  on public.lesson_notes
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.enrollments e
      where e.user_id = (select auth.uid())
        and e.course_slug = lesson_notes.course_slug
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
  );

alter policy "aluno altera a própria anotação em curso com matrícula ativa"
  on public.lesson_notes
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.enrollments e
      where e.user_id = (select auth.uid())
        and e.course_slug = lesson_notes.course_slug
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
  );

-- Sem atualização retroativa de propósito: quem comprou antes de 15/12/2026 comprou sem prazo informado na página
-- (CDC art. 30/31) e continua com expires_at nulo, sem vencimento.
