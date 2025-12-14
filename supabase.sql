-- うつマップ（MVP）テーブル
-- 実行日: 手動（Supabase SQL Editor）
create extension if not exists pgcrypto;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  mood smallint not null,
  comment text null,

  -- 公開用（「だいたいの位置」しか保存しない）
  lat_public double precision not null,
  lng_public double precision not null,

  -- ログイン不要のための匿名ID（端末ローカルに保存して送る）
  client_anon_id text not null,

  -- 通報対応用（MVPでは手動で true にすると非表示）
  is_hidden boolean not null default false
);

-- mood は 1〜5
alter table public.posts
  drop constraint if exists posts_mood_check;
alter table public.posts
  add constraint posts_mood_check check (mood between 1 and 5);

-- コメント上限（DB側でも軽く縛る）
alter table public.posts
  drop constraint if exists posts_comment_len_check;
alter table public.posts
  add constraint posts_comment_len_check check (comment is null or char_length(comment) <= 200);

create index if not exists posts_created_at_idx on public.posts(created_at desc);
create index if not exists posts_bbox_idx on public.posts(lat_public, lng_public);
create index if not exists posts_client_anon_id_idx on public.posts(client_anon_id, created_at desc);

-- RLS は「ONでもOFFでも動く」ように、サーバ側は service role でアクセスする設計。
-- ただし、誤って anon key をサーバに使わないこと。
-- alter table public.posts enable row level security;
