# Certificados de conclusão: diagnóstico e plano

Branch `feat/certificados` (checkout LOJA, a partir de `origin/main` 86efa61). Documento de 17/12/2026: auditoria e
proposta. **As decisões aprovadas depois estão na seção 0 e valem sobre o resto do documento.**

## 0. Decisões aprovadas (17/12/2026)

Migrations aplicadas no Supabase de produção: `certificados` (20261217120000) e `avaliacoes` (20261217130000).

1. **Escopo**: certificados **e** avaliações (um quiz por módulo + avaliação final com caso prático), com tela do
   aluno, correção no servidor, refazer e editor no painel. Perguntas e caso prático vêm da Salete: nada de conteúdo
   clínico inventado; nada publicado (`is_published=false`) até ela enviar.
2. **Regra de elegibilidade** (tudo lido do banco no servidor, nunca do navegador):
   - matrícula `active` e no prazo (`enrollmentGrantsAccess`);
   - as 21 aulas do catálogo concluídas em `lesson_progress`;
   - cada avaliação **publicada e obrigatória** (`is_published and is_required`) do curso aprovada: alguma tentativa
     com `passed=true` (vale a melhor nota);
   - **avaliação final obrigatória sempre**: sem avaliação final publicada, ninguém é elegível;
   - nome completo no perfil (`profiles.full_name` não vazio);
   - configuração com `enabled=true` e `workload_minutes` > 0.
   Nota mínima e número de tentativas são de cada avaliação (padrão no editor: 70% e ilimitadas). As chaves antigas
   `min_score_percent` e `required_assessments` da configuração são ignoradas.
3. **`final_score`** = melhor nota aprovada da avaliação final. Privada: não aparece no certificado nem na validação
   pública (o aluno vê as próprias notas só na tela das avaliações).
4. **Carga horária**: a do certificado é `workload_minutes` da configuração, confirmada pela responsável no painel. O
   painel mostra a soma sugerida (`suggestWorkloadMinutes` em `src/lib/certificates/workload.ts`): vídeo
   (`lesson_videos`, hoje 16.180 s = 270 min) + leitura (`reading_minutes` na configuração; estimativa inicial 72 min =
   14.244 palavras dos 11 PDFs a 200 palavras/min) + `estimated_minutes` das avaliações obrigatórias publicadas. Hoje:
   342 min = 5h42min, mais as avaliações. Formato no certificado: `formatWorkload` (342 → "5h42min").
   O "333 min" do painel Stream é armazenamento da conta Mux (26 assets, 5 deles versões antigas), não duração do curso.
5. **Reembolso ou estorno** (webhook Kiwify): revoga automaticamente o certificado ativo, com motivo, registra auditoria
   e a página pública passa a mostrar REVOGADO.
6. **Token**: `src/lib/certificates/token.ts` (32 bytes em base64url; banco guarda SHA-256 em hex; formato conferido
   antes de consultar).
7. **Conteúdo programático padrão**: títulos dos 6 módulos do catálogo, separados por "; ". `content_summary` na
   configuração substitui.
8. **No PDF**: rótulo "Nº do certificado" (não "código de validação"); carga horária sem "26 aulas"; só o nome impresso
   de Maria Salete Brocca Denoni na assinatura (sem imagem).

## 1. Diagnóstico

### Arquitetura real (confirmada no repositório e no banco)

| Item | O que existe | Onde |
|---|---|---|
| Frontend | Next.js 16.4.6 (App Router), React 19.3, CSS Modules | `package.json` |
| Hospedagem | Netlify (produção = merge no `main`) | memória `netlify-producao` |
| Backend | Server Actions para gravar; route handlers para GET e webhooks. **Não há Supabase Edge Functions em uso** (o webhook da Kiwify roda na Netlify) | `src/app/area-do-aluno/lesson-actions.ts`, `src/app/api/kiwify/webhook/route.ts` |
| Auth | Supabase Auth; `getStudentSession` / `requireStudentSession` | `src/lib/content/student.ts:53-81` |
| Clientes Supabase | servidor com a chave pública; service role só no servidor | `src/lib/supabase/server.ts:11`, `src/lib/supabase/admin.ts:9` |
| Banco | **um único projeto Supabase, que é a produção** (`salete-brocca`, sa-east-1). Não há ambiente de teste | Supabase |
| Cursos | **não existe tabela de cursos**: catálogo em código, 6 módulos e 21 aulas (`M00_A01`…`M05_A02`), chave `course_slug` | `src/lib/content/courses.ts` |
| Matrícula | `enrollments` (status `active/refunded/chargeback/canceled`, `expires_at`); regra `enrollmentGrantsAccess` | migration `20261117120000`, `src/lib/content/enrollment-access.ts` |
| Progresso | `lesson_progress`, gravado pelo botão **"Concluir aula"** (clique manual). O aluno pode desmarcar (RLS de delete). Não depende do vídeo | `src/components/student/CompleteLessonButton.tsx`, `lesson-actions.ts:23` |
| Admin | `/admin` com `requireAdmin` (tabela `user_roles`); auditoria imutável `admin_audit_logs` + `logAdminAction` | `src/lib/admin/auth.ts:79-145` |
| Storage | `materiais` (privado), `site-media` (público). URL assinada de 60 s | `src/lib/content/material-download.ts:26` |
| Limite de consultas | em memória por instância + `blocked_ips` | `src/lib/security/rate-limit.ts` |
| PDF / QR | **nenhuma biblioteca instalada**; fontes só via `next/font/google` (sem TTF no disco); logos em PNG | `public/brand/logo/` |
| Testes | só Playwright (sem vitest/jest); login real depende de `TEST_STUDENT_EMAIL/PASSWORD` | `playwright.config.ts`, `tests/` |
| URL oficial | `NEXT_PUBLIC_SITE_URL` → `URL` da Netlify → `https://saletebrocca.com` | `src/lib/site-url.ts:11` |

### Ponto em que o sistema reconhece a conclusão

**Não existe registro de conclusão.** O "Curso concluído" é só calculado na tela:
`getCourseProgress` em `src/lib/content/student.ts:194` (`finished = completed === total`). Nada é gravado quando o
aluno marca a última aula.

### Requisitos de elegibilidade pedidos x o que existe

| Requisito | Situação |
|---|---|
| Matrícula válida e ativa | **Existe** (`enrollments` + `enrollmentGrantsAccess`) |
| Todas as aulas obrigatórias | **Existe, mas fraco**: é um clique do aluno, que ele pode desfazer |
| Quizzes dos 6 módulos | **Não existe** (nem código, nem tabela, nem área de membros na Kiwify: lista vazia) |
| Avaliação final (caso prático) | **Não existe** |
| Nota mínima 70% | **Não configurada em lugar nenhum** |
| Refazer avaliações | **Não existe** |

A landing page publicada promete "Quizzes interativos" e "Certificado de conclusão" (`public/lp/dificuldades-na-aprendizagem/index.html:418`).

### Carga horária: os números não batem

| Fonte | Valor |
|---|---|
| Plano de infraestrutura de vídeo (18/11) | 21 aulas, 220 min |
| **Duração real dos 21 vídeos na Mux** (`lesson_videos.duration_seconds`) | **16.180 s = 269 min 40 s ≈ 4h30** |
| Landing page publicada (`/lp`) | "21 videoaulas + apresentação e introdução · 333 min" |
| Artefato do certificado | "5h33min · 26 aulas" |
| `courses.ts` e `docs/12-PENDENCIAS-JURIDICAS-LANCAMENTO.md` | carga horária **não confirmada** (pendência jurídica) |

Observações:
- As 21 aulas do catálogo **já incluem** a apresentação e a introdução (módulo 0). Não há 23 nem 26 aulas.
- A landing page anuncia cerca de 63 min a mais do que o vídeo gravado. Uma carga horária pode legitimamente somar
  leitura dos PDFs e atividades, mas isso é decisão da responsável, não do sistema.
- **Conclusão: não há valor oficial.** A carga horária fica configurável no painel, vazia, e a emissão fica bloqueada
  enquanto estiver vazia.

### Outros achados

- **Nome do aluno**: dos 2 alunos com matrícula ativa, **1 está sem nome** em `profiles.full_name`. Sem nome não há
  certificado.
- **Assinatura**: o modelo tem só o espaço, sem imagem. O repositório é **público**: uma assinatura digitalizada nunca
  pode ir para o git.
- **Número sequencial**: o modelo chama `SB-DA-000001` de "Código de validação". Se a validação aceitasse esse número,
  qualquer pessoa percorreria a sequência e colheria nomes (problema de LGPD). A validação pública será **só pelo
  token** do QR Code.

## 2. Plano de implementação

### Decisões de arquitetura

1. **Chave do curso = `course_slug`** (não há tabela `courses`). Divergência consciente do pedido (`course_id`).
2. **Configuração oficial por curso** em `site_settings` (tabela que já existe, só admin grava), chave
   `certificado_dificuldades_na_aprendizagem` (a tabela só aceita `[a-z0-9_]`):
   `enabled` (começa **false**), `workload_minutes` (começa **vazio**), `number_prefix` (`SB-DA`),
   `instructor_name`, `content_summary` (vazio = títulos dos 6 módulos do catálogo), `min_score_percent` e
   `required_assessments` (vazios). Editável na nova seção Certificados do painel.
3. **Elegibilidade numa função pura** (`src/lib/certificates/eligibility.ts`): recebe matrícula, aulas concluídas,
   resultados de avaliação, regras e nome; devolve `elegível` ou a lista do que falta. O servidor lê tudo do banco
   (nunca do navegador). Hoje a fonte de avaliações devolve lista vazia; quando os quizzes existirem, ela é ligada
   sem mudar o resto.
4. **Emissão idempotente, sem estado pela metade**:
   1. confere a elegibilidade no servidor;
   2. reserva o número (`reserve_certificate_number()`), gera token de 32 bytes (`crypto.randomBytes`) e o PDF em memória;
   3. envia o PDF para `certificados/<user_id>/<id>.pdf`;
   4. insere a linha. O índice único parcial `(user_id, course_slug) where status = 'issued'` impede o segundo
      certificado; quem perde a corrida apaga o próprio arquivo e devolve o certificado que já existe.
   A linha só existe quando o PDF existe. Só o hash SHA-256 do token vai para o banco.
5. **Quando emite**: ao marcar a última aula (em `setLessonCompleted`, sem atrapalhar o salvamento da aula) e ao abrir
   a página do curso já elegível (recupera falhas e alunos que já concluíram). Desmarcar aula depois **não** revoga.
6. **Snapshots imutáveis**: nome, título, conteúdo programático, responsável e carga horária gravados na emissão; um
   gatilho do banco recusa qualquer alteração neles e qualquer volta de `revoked` para `issued`. Reemissão = revogar a
   antiga (com motivo) e emitir nova.
7. **PDF**: `pdf-lib` + `@pdf-lib/fontkit` + `qrcode` (gratuitas, MIT). A4 paisagem, texto vetorial com Noto Sans e
   Martel embutidas (TTF, licença OFL, no repositório), QR desenhado em vetor, logo oficial
   `public/brand/logo/simbolo-cor.png`. Composição do "Modelo próprio — 1 assinatura". Nome: começa em 36 pt, reduz
   até 24 pt e então quebra em até 2 linhas, sempre dentro da área de segurança. Fontes e logo entram no pacote da
   função da Netlify por `outputFileTracingIncludes` no `next.config.ts` (conferido num deploy preview).
8. **Validação pública** `/validar-certificado/[token]`: página no servidor, sem login, `noindex`, sem cache. Limite de
   consultas por IP (`checkRateLimit` + `blocked_ips`), formato do token conferido antes do banco, hash calculado no
   servidor, leitura só das colunas públicas com service role. Estados: **VÁLIDO**, **REVOGADO**, **NÃO ENCONTRADO**.
   Mostra: marca, status, nome, curso, carga horária, data de emissão, responsável, número. Nunca e-mail, CPF,
   telefone, pagamento ou nota.
9. **Download**: rotas `GET /api/certificados/[id]/ver` e `/baixar` conferem sessão e dono, e redirecionam para URL
   assinada de 60 s (mesmo padrão dos materiais). O certificado continua disponível mesmo após o fim do prazo de acesso.
10. **Área do Aluno**: na página do curso, painel de conclusão (mensagem, elegibilidade confirmada, número, data,
    "Visualizar certificado", "Baixar certificado em PDF") ou a lista do que falta. Avisos de sucesso e erro sempre em
    destaque.
11. **Painel admin, seção Certificados**: lista com busca por nome e número, filtros de curso e status, ver PDF, data,
    revogar com justificativa, reemitir, histórico (de `admin_audit_logs`), e a configuração do item 2. Só admin.
    Revogação aparece na hora na página pública; nada é apagado.
12. **Auditoria**: `admin_audit_logs` (já imutável): `certificate.issued` (sem admin), `certificate.revoked`,
    `certificate.reissued`, `certificate.settings_updated`. Na revogação, se o registro de auditoria falhar, a ação
    avisa o erro (não engole).

### Fases e commits

1. Migration (abaixo) + tipos.
2. Núcleo: formato da carga horária, elegibilidade, gerador de PDF, emissão + testes.
3. Área do Aluno: painel de conclusão e rotas de visualizar/baixar.
4. Página pública de validação.
5. Painel admin.
6. Testes ponta a ponta, revisão independente, PR. **Sem merge (= produção) sem sua autorização.**

### Testes previstos

Sem adicionar vitest: specs do Playwright importam os módulos TypeScript puros.
- Lógica (sem navegador): cenários 1 a 5 e 7 (elegibilidade e idempotência), 13 (nomes curtos e longos cabem),
  formato 333 → 5h33min, hash do token, tamanho mínimo do módulo do QR impresso (14).
- Integração (precisa do banco): 6, 8 a 12 e 15. Rodam com um aluno de teste e um certificado de teste, apagados no
  fim. Para rodar localmente é preciso `SUPABASE_SERVICE_ROLE_KEY` no `.env.local` (você coloca; nunca no chat nem no
  git).
- Legibilidade do QR **impresso** e download no celular real precisam de uma conferência sua com o PDF de teste.

## 3. Migration proposta (não aplicada)

`supabase/migrations/20261217120000_certificados.sql`

```sql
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
```

### Estrutura final da tabela `certificates`

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | uuid | PK |
| `user_id` | uuid | aluno; vira nulo se a conta for apagada (o certificado continua validável) |
| `course_slug` | text | no lugar de `course_id` |
| `certificate_number` | text, único | `SB-DA-000001` (exibido, **não** valida) |
| `verification_token_hash` | text, único | SHA-256 do token do QR |
| `workload_minutes` | integer | da configuração, na emissão |
| `final_score` | numeric(5,2) | privado; nulo enquanto não houver avaliação |
| `status` | text | `issued` ou `revoked` |
| `issued_at` | timestamptz | data e hora da emissão (= conclusão registrada) |
| `pdf_storage_path` | text | `certificados/<user_id>/<id>.pdf` |
| `student_name_snapshot`, `course_title_snapshot`, `course_content_snapshot`, `instructor_name_snapshot` | text | congelados |
| `replaces_certificate_id` | uuid | reemissão aponta para o revogado |
| `revoked_at`, `revoked_by`, `revocation_reason` | | revogação com justificativa obrigatória |

## 4. Variáveis de ambiente

Nenhuma nova. Usa `NEXT_PUBLIC_SITE_URL` (domínio do QR), `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY` (já na Netlify).

## 5. Pendências para ativar em produção

- [ ] Regra de aprovação (só aulas, ou aulas + quizzes + avaliação final com nota mínima).
- [ ] Carga horária oficial.
- [ ] Texto do conteúdo programático (padrão: títulos dos 6 módulos).
- [ ] Nome completo de cada aluno no perfil (1 dos 2 ativos está sem nome).
- [ ] Assinatura: só o nome impresso (padrão) ou imagem enviada ao Storage privado.
- [ ] O que fazer com o certificado em reembolso/estorno e em exclusão de conta (LGPD).
- [ ] Aplicar a migration em produção (único banco) com sua aprovação.
- [ ] Ligar `enabled` na configuração.
- [ ] Corrigir a landing page se os 333 min e os quizzes não forem confirmados (exposição pelo CDC).

## Estado final da implementação (18/12/2026)

**Aplicado em produção:** migrations `certificados` (20261217120000) e `avaliacoes` (20261217130000).
**Escrita, NÃO aplicada:** `20261218100000_certificados_ajustes_revisao.sql` (trigger aceita `revoked_by` nulo; sequência sem acesso público). Precisa de aprovação.

**Fluxo:** aula concluída, quiz aprovado ou visita às páginas Aulas e Avaliações do curso chama `ensureCertificate`, que confere elegibilidade no servidor, reserva o número, gera o PDF vetorial, guarda no bucket privado `certificados` e grava em `certificates`. Idempotente (índice único parcial). Download por `/api/certificados/[id]` (URL assinada de 60 s); validação pública em `/validar-certificado/[token]` (só o hash do token é guardado). Reembolso/estorno revoga sozinho. Admin: `/admin/certificados` (lista, ficha, ver PDF, revogar, reemitir, configuração).

**Variáveis de ambiente novas:** nenhuma.

**Para ativar em produção (a emissão está desligada: `enabled:false`):**
1. Confirmar a carga horária oficial e gravá-la em Admin > Certificados (soma sugerida: vídeo + leitura + avaliações).
2. Salete entregar as perguntas dos quizzes e o caso prático (nada publicado); publicar em Admin > Avaliações.
3. Alunos precisam ter nome completo no perfil.
4. Aprovar e aplicar a migration de ajustes.
5. Deploy preview: conferir fontes/logo no pacote da função, PDF no celular e leitura do QR impresso.
6. Decisões abertas: reemissão automática após nova compra; cancelamento Hotmart não revoga; tentativas ilimitadas nos quizzes.

### Quiz por aula e menu do curso (18/12/2026, branch feat/quiz-por-aula; ainda não aplicado)

**Ordem obrigatória: aplicar a migration ANTES do deploy deste código.** O código lê e grava `lesson_code`; sem a coluna, a criação no admin, `/avaliacoes/[id]` e a emissão de certificados falham.

- **Menu:** dentro de /area-do-aluno/cursos/[slug]/** a barra global dá lugar à do curso: Meus cursos (volta à lista), Aulas (módulos e progresso) e Avaliações (certificado, quizzes das aulas, dos módulos e avaliação final).
- **Quiz da aula:** aparece ao fim da aula, é respondido ali mesmo e nunca trava a aula nem o "Concluir aula". Publicado, é sempre obrigatório para o certificado, como a final (o admin não mostra o campo "Obrigatória" nesse tipo): entra nas pendências como "Quiz da aula 1.2 — título"; com mais de 5 pendentes a tela junta numa linha.
- **Banco:** `supabase/migrations/20261218150000_quiz_por_aula.sql` (NÃO aplicada; precisa de aprovação): coluna `lesson_code`, tipo `lesson_quiz`, checks de coerência e um quiz por aula. Admin > Avaliações cria o quiz escolhendo a aula.
