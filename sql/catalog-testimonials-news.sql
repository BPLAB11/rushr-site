-- Catalogue des logiciels (statuts administrables), témoignages et actualités du site.
-- Appliqué sur Supabase le 2026-12-05 (migration site_catalog_testimonials_news). Modifiables depuis l'admin (admin-reviews.html).
create table if not exists public.catalog_items (
  slug text primary key,
  name text not null,
  category text not null default 'video' check (category in ('video','audio','files')),
  status text not null default 'soon' check (status in ('available','beta','soon')),
  sort int not null default 100,
  video_url text,
  visible boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.catalog_items enable row level security;
create policy catalog_items_read on public.catalog_items for select to anon, authenticated using (visible);  -- les admins lisent tout via la règle _admin (anon ne peut pas appeler is_admin)
create policy catalog_items_admin on public.catalog_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
insert into public.catalog_items (slug,name,category,status,sort) values
  ('rushr','Rushr','video','beta',10), ('rename','RENAME','files','available',20),
  ('soundbox','SoundBox','audio','soon',30), ('soniq','SONIQ','audio','soon',40)
on conflict (slug) do nothing;

create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  product text references public.catalog_items(slug) on delete set null,
  author text not null, role text,
  quote_fr text not null, quote_en text,
  rating int check (rating between 1 and 5),
  published boolean not null default false,
  sort int not null default 100,
  created_at timestamptz not null default now()
);
alter table public.testimonials enable row level security;
create policy testimonials_read on public.testimonials for select to anon, authenticated using (published);
create policy testimonials_admin on public.testimonials for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.news_posts (
  id uuid primary key default gen_random_uuid(),
  product text references public.catalog_items(slug) on delete set null,
  title_fr text not null, title_en text, body_fr text, body_en text, url text,
  published boolean not null default true,
  published_at timestamptz not null default now()
);
alter table public.news_posts enable row level security;
create policy news_posts_read on public.news_posts for select to anon, authenticated using (published);
create policy news_posts_admin on public.news_posts for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.catalog_items, public.testimonials, public.news_posts to anon, authenticated;
grant insert, update, delete on public.catalog_items, public.testimonials, public.news_posts to authenticated;
