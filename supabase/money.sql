-- Money tracker storage (service role only: RLS on, no policies).
create table if not exists public.money_docs (
  name text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.money_docs enable row level security;
create table if not exists public.money_photos (
  id text primary key,
  data text not null,
  created_at timestamptz not null default now()
);
alter table public.money_photos enable row level security;
revoke all on public.money_docs from anon, authenticated;
revoke all on public.money_photos from anon, authenticated;
