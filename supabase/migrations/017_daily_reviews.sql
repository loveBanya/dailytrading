-- 일별 「오늘의 복기」본문 + 답글 코멘트

create table if not exists public.daily_reviews (
  day_key text primary key,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists daily_reviews_updated_at on public.daily_reviews;
create trigger daily_reviews_updated_at
  before update on public.daily_reviews
  for each row execute function public.set_updated_at();

alter table public.daily_reviews enable row level security;

drop policy if exists "Allow public read daily_reviews" on public.daily_reviews;
create policy "Allow public read daily_reviews"
  on public.daily_reviews for select using (true);

drop policy if exists "Allow public write daily_reviews" on public.daily_reviews;
create policy "Allow public write daily_reviews"
  on public.daily_reviews for all using (true) with check (true);

create table if not exists public.daily_review_comments (
  id uuid primary key default gen_random_uuid(),
  day_key text not null references public.daily_reviews (day_key) on delete cascade,
  parent_id uuid references public.daily_review_comments (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists daily_review_comments_day_idx
  on public.daily_review_comments (day_key, created_at);

create index if not exists daily_review_comments_parent_idx
  on public.daily_review_comments (parent_id);

drop trigger if exists daily_review_comments_updated_at on public.daily_review_comments;
create trigger daily_review_comments_updated_at
  before update on public.daily_review_comments
  for each row execute function public.set_updated_at();

alter table public.daily_review_comments enable row level security;

drop policy if exists "Allow public read daily_review_comments" on public.daily_review_comments;
create policy "Allow public read daily_review_comments"
  on public.daily_review_comments for select using (true);

drop policy if exists "Allow public write daily_review_comments" on public.daily_review_comments;
create policy "Allow public write daily_review_comments"
  on public.daily_review_comments for all using (true) with check (true);
