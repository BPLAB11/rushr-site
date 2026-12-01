-- Espace client (CDC étape 4) : historique des versions et commandes de l'utilisateur.
-- Ajouts seulement : rien de ce qui existe n'est modifié.

-- 1) Historique des versions publiées (app_versions ne garde que la dernière par plateforme).
create table if not exists public.app_version_history (
  id uuid primary key default gen_random_uuid(),
  product text not null default 'RUSHR',
  platform text not null,
  version text not null,
  changelog text,
  mandatory boolean not null default false,
  released_at timestamptz not null default now(),
  unique (product, platform, version)
);
alter table public.app_version_history enable row level security;
drop policy if exists app_version_history_read on public.app_version_history;
create policy app_version_history_read on public.app_version_history for select to anon, authenticated using (true);
grant select on public.app_version_history to anon, authenticated;

-- Chaque publication (nouvelle ligne ou version changée) est recopiée dans l'historique.
create or replace function public.app_versions_to_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.latest_version is distinct from old.latest_version
     or new.changelog is distinct from old.changelog then
    insert into public.app_version_history (product, platform, version, changelog, mandatory, released_at)
    values ('RUSHR', new.platform, new.latest_version, new.changelog, coalesce(new.mandatory,false), now())
    on conflict (product, platform, version)
    do update set changelog = excluded.changelog, mandatory = excluded.mandatory;
  end if;
  return new;
end $$;
revoke all on function public.app_versions_to_history() from public, anon, authenticated;

drop trigger if exists trg_app_versions_history on public.app_versions;
create trigger trg_app_versions_history after insert or update on public.app_versions
for each row execute function public.app_versions_to_history();

-- Reprise des versions en ligne aujourd'hui.
insert into public.app_version_history (product, platform, version, changelog, mandatory, released_at)
select 'RUSHR', platform, latest_version, changelog, coalesce(mandatory,false), created_at from public.app_versions
on conflict (product, platform, version) do nothing;

-- 2) Commandes de la boutique de l'utilisateur connecté (rattachées par e-mail, sans l'adresse de livraison).
create or replace function public.get_my_orders()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'reference', o.reference,
      'status', o.status,
      'created_at', o.created_at,
      'paid_at', o.paid_at,
      'currency', o.currency,
      'subtotal_cents', o.subtotal_cents,
      'shipping_cents', o.shipping_cents,
      'total_cents', o.total_cents,
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i->>'id', 'qty', i->'qty', 'size', i->>'size', 'kind', case when i->>'product_uid' like 'mug%' then 'mug' else 'apparel' end, 'unit_cents', i->'unit_cents')), '[]'::jsonb)
                from jsonb_array_elements(coalesce(o.items,'[]'::jsonb)) i),
      'tracking', o.tracking
    ) order by o.created_at desc), '[]'::jsonb)
  from public.shop_orders o
  where auth.uid() is not null
    and lower(o.email) = lower((select email from auth.users where id = auth.uid()))
    and o.status <> 'pending';
$$;
revoke all on function public.get_my_orders() from public, anon;
grant execute on function public.get_my_orders() to authenticated;
