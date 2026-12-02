-- CDC étape 5 : vente des licences par Stripe (abonnement annuel).
-- Ajouts seulement. Les fonctions de bail de l'app (activate_device, renew_lease) ne changent pas :
-- elles acceptent une licence au statut ACTIVE, et une licence échue passe au statut EXPIRED.

-- Formules en vente, configurables par produit (le prix affiché vient d'ici, le prix encaissé de Stripe).
create table if not exists public.billing_plans (
  id text primary key,                      -- ex. rushr_annual
  product text not null,                    -- ex. RUSHR
  plan text not null,                       -- valeur écrite dans licenses.plan (ex. ANNUAL)
  label_fr text not null,
  label_en text not null,
  amount_cents integer not null,
  currency text not null default 'EUR',
  interval text,                            -- 'year', 'month' ou null (paiement unique)
  max_devices integer not null default 2,
  stripe_price_id_test text,
  stripe_price_id_live text,
  active boolean not null default true,
  sort integer not null default 0
);
alter table public.billing_plans enable row level security;
drop policy if exists billing_plans_read on public.billing_plans;
create policy billing_plans_read on public.billing_plans for select to anon, authenticated using (active);
grant select on public.billing_plans to anon, authenticated;

create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text not null unique,
  livemode boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_subscriptions (
  stripe_subscription_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  license_id uuid references public.licenses(id) on delete set null,
  plan_id text references public.billing_plans(id),
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  livemode boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.billing_invoices (
  stripe_invoice_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_subscription_id text,
  number text,
  status text,
  amount_paid integer,
  amount_tax integer,
  currency text,
  hosted_invoice_url text,
  invoice_pdf text,
  livemode boolean not null default false,
  created_at timestamptz not null default now()
);

-- Événements Stripe déjà traités (un webhook peut arriver plusieurs fois).
create table if not exists public.billing_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;
alter table public.billing_subscriptions enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.billing_events enable row level security;

drop policy if exists billing_subscriptions_own on public.billing_subscriptions;
create policy billing_subscriptions_own on public.billing_subscriptions for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists billing_invoices_own on public.billing_invoices;
create policy billing_invoices_own on public.billing_invoices for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists billing_customers_admin on public.billing_customers;
create policy billing_customers_admin on public.billing_customers for select to authenticated using (public.is_admin());
grant select on public.billing_subscriptions, public.billing_invoices, public.billing_customers to authenticated;

-- Journal des licences : deux nouveaux événements, « billing » (paiement Stripe) et « expired » (échéance).
alter table public.license_audit drop constraint if exists license_audit_event_check;
alter table public.license_audit add constraint license_audit_event_check check (event = any (array[
  'activate','renew','revoke','release_immediate','deactivate_self','denied','quota_reset','billing','expired']));

-- Appelée par le webhook Stripe (service_role) : crée ou prolonge la licence du client.
-- La licence existante du produit est mise à jour sur place (même clé, mêmes appareils activés).
create or replace function public.service_billing_apply_subscription(
  p_user_id uuid, p_subscription_id text, p_plan_id text, p_status text,
  p_period_end timestamptz, p_cancel_at_period_end boolean, p_livemode boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan public.billing_plans;
  v_lic uuid;
  v_email text;
  v_usable boolean := p_status in ('active','trialing','past_due');
begin
  select * into v_plan from public.billing_plans where id = p_plan_id;
  if v_plan.id is null then raise exception 'UNKNOWN_PLAN %', p_plan_id; end if;
  select email into v_email from auth.users where id = p_user_id;

  select license_id into v_lic from public.billing_subscriptions where stripe_subscription_id = p_subscription_id;
  if v_lic is null then
    select id into v_lic from public.licenses
      where (user_id = p_user_id or (user_id is null and lower(assigned_email) = lower(v_email)))
        and upper(coalesce(product,'RUSHR')) = v_plan.product
      order by created_at desc limit 1;
  end if;

  if v_lic is null then
    if not v_usable then return null; end if;
    insert into public.licenses(license_key, status, plan, max_devices, user_id, assigned_email, product, expires_at, notes)
    values (public.gen_license_key(), 'ACTIVE', v_plan.plan, v_plan.max_devices, p_user_id, lower(v_email), v_plan.product,
            p_period_end + interval '3 days', 'Stripe : ' || p_subscription_id)
    returning id into v_lic;
  elsif v_usable then
    -- Une licence ADMIN n'est jamais rétrogradée.
    update public.licenses set
      status = 'ACTIVE',
      plan = case when plan = 'ADMIN' then plan else v_plan.plan end,
      max_devices = greatest(max_devices, v_plan.max_devices),
      expires_at = case when plan = 'ADMIN' then expires_at else p_period_end + interval '3 days' end,
      user_id = coalesce(user_id, p_user_id)
    where id = v_lic;
  end if;
  -- Abonnement résilié ou impayé : on ne coupe rien ici, la licence s'arrête à sa date d'échéance (tâche quotidienne).

  insert into public.billing_subscriptions(stripe_subscription_id, user_id, license_id, plan_id, status, current_period_end, cancel_at_period_end, livemode, updated_at)
  values (p_subscription_id, p_user_id, v_lic, p_plan_id, p_status, p_period_end, coalesce(p_cancel_at_period_end,false), coalesce(p_livemode,false), now())
  on conflict (stripe_subscription_id) do update set
    license_id = excluded.license_id, plan_id = excluded.plan_id, status = excluded.status,
    current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now();

  insert into public.license_audit(license_id, event, actor) values (v_lic, 'billing', 'stripe:' || p_status);
  return v_lic;
end $$;
revoke all on function public.service_billing_apply_subscription(uuid,text,text,text,timestamptz,boolean,boolean) from public, anon, authenticated;
grant execute on function public.service_billing_apply_subscription(uuid,text,text,text,timestamptz,boolean,boolean) to service_role;

-- Tâche quotidienne : une licence dont la date d'échéance est passée devient EXPIRED.
-- Les licences sans date (BETA actuelles, ADMIN) ne sont pas touchées.
create or replace function public.expire_due_licenses()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with x as (
    update public.licenses set status = 'EXPIRED'
    where status = 'ACTIVE' and plan <> 'ADMIN' and expires_at is not null and expires_at < now()
    returning id)
  insert into public.license_audit(license_id, event, actor) select id, 'expired', 'cron' from x;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.expire_due_licenses() from public, anon, authenticated;

select cron.unschedule('expire-licenses') where exists (select 1 from cron.job where jobname = 'expire-licenses');
select cron.schedule('expire-licenses', '15 3 * * *', $$select public.expire_due_licenses()$$);

insert into public.billing_plans(id, product, plan, label_fr, label_en, amount_cents, currency, interval, max_devices, stripe_price_id_test, sort)
values ('rushr_annual', 'RUSHR', 'ANNUAL', 'Licence annuelle', 'Annual license', 4900, 'EUR', 'year', 2, 'price_1Ui1oKRusJl2wZoPY1QRKSPf', 1)
on conflict (id) do update set stripe_price_id_test = excluded.stripe_price_id_test;

-- Affichage sur le site (prix, boutons S'abonner) seulement quand on_sale = true : à activer au lancement,
-- une fois les clés Stripe et le webhook en place.
alter table public.billing_plans add column if not exists on_sale boolean not null default false;
