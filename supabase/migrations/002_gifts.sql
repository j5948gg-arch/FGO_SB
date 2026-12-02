-- 已經建立過資料表的專案：執行這一段新增「禮物箱」（需先執行過 001_ledger.sql）
-- 全新專案請直接執行 ../schema.sql，不需要這個檔案。
create table if not exists public.gifts (
  id           uuid primary key default gen_random_uuid(),
  audience     text not null default 'user' check (audience in ('user','all')),
  user_id      uuid references public.profiles(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 40),
  body         text not null default '' check (char_length(body) <= 500),
  items        jsonb not null,
  from_name    text not null default '官方',
  batch        text,
  include_new  boolean not null default false,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz
);
create index if not exists gifts_user on public.gifts (user_id);
create index if not exists gifts_all on public.gifts (audience, created_at desc);
create table if not exists public.gift_claims (
  gift_id      uuid not null references public.gifts(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  claimed_at   timestamptz not null default now(),
  applied_at   timestamptz,
  primary key (gift_id, user_id)
);
alter table public.gifts       enable row level security;
alter table public.gift_claims enable row level security;
