-- Quiz por aula: além do quiz por módulo e da avaliação final, cada aula pode ter o seu quiz ('lesson_quiz'),
-- mostrado ao fim da aula. Regras:
--   * lesson_code identifica a aula (ex.: M01_A02, o mesmo código de lesson_progress) e só existe em 'lesson_quiz'.
--   * Nos quizzes de aula, module_number é o módulo da própria aula (derivado do código, conferido por um check).
--   * Um quiz por aula por curso (índice único parcial). Os índices de module_quiz e final continuam como estão.
--   * RLS e permissões não mudam. O aluno lê public.assessments por um grant de TABELA inteira (não por coluna), então
--     lesson_code já fica legível sem novo grant; correct_option_id continua só do service role (grant por coluna em
--     assessment_questions, que esta migration não toca).
--   * Aplicar uma única vez (não é reexecutável). Os nomes dos checks removidos são os da migration 20261217130000.
--   * Quizzes de módulo e final já existentes continuam válidos (lesson_code nulo).

alter table public.assessments
  add column lesson_code text;

comment on column public.assessments.lesson_code is
  'Código da aula (ex.: M01_A02) quando kind = ''lesson_quiz''; nulo nos demais tipos.';

-- Novo tipo. Sem "if exists": se o nome não existir, a migration falha em vez de deixar o check antigo valendo.
alter table public.assessments drop constraint assessments_kind_check;
alter table public.assessments
  add constraint assessments_kind_check check (kind in ('module_quiz', 'lesson_quiz', 'final'));

-- Quiz de módulo e de aula têm module_number; só a avaliação final não tem.
alter table public.assessments drop constraint assessments_module_matches_kind;
alter table public.assessments
  add constraint assessments_module_matches_kind
  check ((kind in ('module_quiz', 'lesson_quiz')) = (module_number is not null));

-- Coerência do código: quiz de aula exige M<módulo>_A<aula> com o módulo igual a module_number; os outros não têm código.
-- O CASE evita converter para número um texto que não tem o formato (o AND não garante a ordem de avaliação).
alter table public.assessments
  add constraint assessments_lesson_code_matches_kind
  check (
    case kind
      when 'lesson_quiz' then
        case
          when lesson_code ~ '^M[0-9]{2}_A[0-9]{2}$' then module_number = substr(lesson_code, 2, 2)::smallint
          else false
        end
      else lesson_code is null
    end
  );

create unique index assessments_one_quiz_per_lesson
  on public.assessments (course_slug, lesson_code) where kind = 'lesson_quiz';
