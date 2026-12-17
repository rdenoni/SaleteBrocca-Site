-- Avaliações do curso: um quiz por módulo e uma avaliação final (caso prático + múltipla escolha). Regras:
--   * O gabarito (assessment_questions.correct_option_id) nunca é legível pelo aluno: só o servidor corrige.
--   * O aluno lê as avaliações publicadas e as perguntas (sem gabarito) de curso com matrícula ativa e no prazo.
--   * Tentativas são gravadas só pelo servidor, já corrigidas; o aluno lê só as próprias. Ninguém altera tentativa.
--   * O painel admin grava com service role depois de requireAdmin (mesmo padrão das outras seções).

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  course_slug text not null check (course_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind text not null check (kind in ('module_quiz', 'final')),
  module_number smallint check (module_number between 0 and 99),
  title text not null check (btrim(title) <> ''),
  -- Na avaliação final: o texto do caso prático.
  instructions text not null default '',
  passing_score_percent smallint not null check (passing_score_percent between 1 and 100),
  -- Nulo = tentativas ilimitadas (vale a melhor nota).
  max_attempts smallint check (max_attempts > 0),
  -- Tempo estimado para responder; entra na soma sugerida da carga horária.
  estimated_minutes smallint check (estimated_minutes > 0),
  is_required boolean not null default true,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assessments_module_matches_kind check ((kind = 'module_quiz') = (module_number is not null))
);

comment on table public.assessments is
  'Quizzes por módulo e avaliação final de cada curso. Editados só pelo painel admin (service role).';

create unique index assessments_one_quiz_per_module
  on public.assessments (course_slug, module_number) where kind = 'module_quiz';
create unique index assessments_one_final_per_course
  on public.assessments (course_slug) where kind = 'final';

create trigger assessments_touch_updated_at
  before update on public.assessments
  for each row execute function private.touch_updated_at();

create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  position smallint not null default 0 check (position >= 0),
  prompt text not null check (btrim(prompt) <> ''),
  -- [{"id": "a", "text": "..."}, ...], de 2 a 6 alternativas; o gabarito precisa ser uma delas.
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  correct_option_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assessment_questions_correct_is_option
    check (options @> jsonb_build_array(jsonb_build_object('id', correct_option_id)))
);

comment on table public.assessment_questions is
  'Perguntas de múltipla escolha. O aluno nunca lê correct_option_id (sem permissão de coluna).';

create index assessment_questions_assessment_idx on public.assessment_questions (assessment_id, position);

create trigger assessment_questions_touch_updated_at
  before update on public.assessment_questions
  for each row execute function private.touch_updated_at();

create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  assessment_id uuid not null references public.assessments (id) on delete restrict,
  -- {"<question_id>": "<option_id>"}: o que o aluno marcou.
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  correct_count smallint not null check (correct_count >= 0),
  question_count smallint not null check (question_count > 0 and correct_count <= question_count),
  score_percent numeric(5, 2) not null check (score_percent between 0 and 100),
  passed boolean not null,
  submitted_at timestamptz not null default now()
);

comment on table public.assessment_attempts is
  'Tentativas já corrigidas pelo servidor. Só o servidor grava; o aluno lê as próprias; ninguém altera.';

create index assessment_attempts_user_assessment_idx on public.assessment_attempts (user_id, assessment_id);
create index assessment_attempts_assessment_idx on public.assessment_attempts (assessment_id);

-- RLS -----------------------------------------------------------------------------------------------------------
alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_attempts enable row level security;

create policy "aluno lê avaliações publicadas de curso com matrícula ativa"
  on public.assessments for select
  to authenticated
  using (
    is_published
    and exists (
      select 1
      from public.enrollments e
      where e.user_id = (select auth.uid())
        and e.course_slug = assessments.course_slug
        and e.status = 'active'
        and (e.expires_at is null or e.expires_at > now())
    )
  );

-- A subconsulta em assessments roda com o RLS de assessments: só avaliação publicada de curso com matrícula ativa.
create policy "aluno lê perguntas de avaliação que pode ver"
  on public.assessment_questions for select
  to authenticated
  using (exists (select 1 from public.assessments a where a.id = assessment_questions.assessment_id));

create policy "aluno lê as próprias tentativas"
  on public.assessment_attempts for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Permissões (o RLS decide as linhas; as colunas escondem o gabarito) --------------------------------------------
revoke all on public.assessments, public.assessment_questions, public.assessment_attempts from anon, authenticated;
grant select on public.assessments to authenticated;
grant select (id, assessment_id, position, prompt, options) on public.assessment_questions to authenticated;
grant select (id, assessment_id, answers, correct_count, question_count, score_percent, passed, submitted_at)
  on public.assessment_attempts to authenticated;
grant select, insert, update, delete on public.assessments, public.assessment_questions to service_role;
grant select, insert on public.assessment_attempts to service_role;
