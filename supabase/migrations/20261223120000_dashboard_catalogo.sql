-- Catálogo do /dashboard: um registro por documento, peça, texto, link ou decisão do projeto.
-- Só o servidor lê e grava (service_role), depois de conferir o papel admin. Nada aqui é público.
create table public.dashboard_items (
  key text primary key check (key ~ '^[A-Za-z0-9_.:-]{1,160}$'),
  source text not null,
  section text not null,
  title text not null check (btrim(title) <> ''),
  description text not null default '',
  kind text not null default '',
  status text not null,
  status_note text not null default '',
  item_date date,
  url text check (url is null or url ~ '^(https://|/($|[^/\\]))'),
  local_path text,
  thumb_path text,
  body text not null default '',
  position integer not null default 0,
  -- Sumiu da origem na última sincronização. O registro fica, marcado, em vez de ser apagado.
  missing boolean not null default false,
  -- Quando a origem foi conferida (pastas: a cada sincronização; artefatos e Drive: quando alguém revisa a lista).
  checked_at timestamptz not null,
  synced_at timestamptz not null default now()
);

create index dashboard_items_source_synced_idx on public.dashboard_items (source, synced_at);

alter table public.dashboard_items enable row level security;
revoke all on public.dashboard_items from anon, authenticated, service_role;
grant select, insert, update on public.dashboard_items to service_role;

-- Bucket privado das miniaturas. Sem políticas para anon/authenticated: só o servidor assina URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dashboard-thumbs', 'dashboard-thumbs', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
