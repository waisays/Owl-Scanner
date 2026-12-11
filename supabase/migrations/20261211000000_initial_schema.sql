-- 20261211000000_initial_schema.sql
-- Cloud mirror of the on-device SQLite library (folders, documents, pages) for backup and
-- sync on the Supabase FREE tier. Every row belongs to one auth user; Row Level Security
-- makes sure users can only ever see and change their own rows and files.

create table if not exists public.folders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  parent_id uuid references public.folders (id) on delete set null,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.documents (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  page_count integer not null default 0 check (page_count >= 0),
  is_locked boolean not null default false,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.pages (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  position integer not null check (position >= 0),
  storage_path text,            -- object path in the "pages" storage bucket
  width integer not null default 0,
  height integer not null default 0,
  filter text not null default 'original',
  rotation integer not null default 0,
  ocr_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists folders_user_updated_idx on public.folders (user_id, updated_at);
create index if not exists documents_user_updated_idx on public.documents (user_id, updated_at);
create index if not exists pages_document_idx on public.pages (document_id, position);
create index if not exists pages_user_updated_idx on public.pages (user_id, updated_at);

-- Row Level Security: owner-only access on every table.
alter table public.folders enable row level security;
alter table public.documents enable row level security;
alter table public.pages enable row level security;

create policy "folders: owner select" on public.folders for select using (auth.uid() = user_id);
create policy "folders: owner insert" on public.folders for insert with check (auth.uid() = user_id);
create policy "folders: owner update" on public.folders for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "folders: owner delete" on public.folders for delete using (auth.uid() = user_id);

create policy "documents: owner select" on public.documents for select using (auth.uid() = user_id);
create policy "documents: owner insert" on public.documents for insert with check (auth.uid() = user_id);
create policy "documents: owner update" on public.documents for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "documents: owner delete" on public.documents for delete using (auth.uid() = user_id);

create policy "pages: owner select" on public.pages for select using (auth.uid() = user_id);
create policy "pages: owner insert" on public.pages for insert with check (auth.uid() = user_id);
create policy "pages: owner update" on public.pages for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "pages: owner delete" on public.pages for delete using (auth.uid() = user_id);

-- Private storage bucket for page images. Objects live under "<user id>/<document id>/...".
insert into storage.buckets (id, name, public)
values ('pages', 'pages', false)
on conflict (id) do nothing;

create policy "pages bucket: owner read" on storage.objects for select
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pages bucket: owner write" on storage.objects for insert
  with check (bucket_id = 'pages' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pages bucket: owner update" on storage.objects for update
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pages bucket: owner delete" on storage.objects for delete
  using (bucket_id = 'pages' and (storage.foldername(name))[1] = auth.uid()::text);
