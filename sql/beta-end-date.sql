-- Fin de la bêta RUSHR : 1er juillet 2027 à 23 h 59 (heure de Paris).
-- Les 10 licences BETA existantes ont reçu cette date le 2026-12-02 (mise à jour directe).
-- Ce fichier donne la même date à toute licence BETA créée ou attribuée ensuite
-- (claim_beta_key, pool de clés, ajout manuel), sans toucher aux autres plans.
-- La tâche quotidienne expire_due_licenses (billing-stripe.sql) les passe ensuite en EXPIRED,
-- et les fonctions activate_device / renew_lease refusent l'accès dès la date passée.

create or replace function public.beta_end_at()
returns timestamptz language sql immutable set search_path = public as $$
  select timestamptz '2027-07-01 23:59:59 Europe/Paris'
$$;

create or replace function public.licenses_beta_end_default()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.plan = 'BETA' and new.expires_at is null then
    new.expires_at := public.beta_end_at();
  end if;
  return new;
end $$;
revoke all on function public.licenses_beta_end_default() from public, anon, authenticated;

drop trigger if exists trg_licenses_beta_end_default on public.licenses;
create trigger trg_licenses_beta_end_default
  before insert or update of plan, expires_at, assigned_email, user_id on public.licenses
  for each row execute function public.licenses_beta_end_default();

-- Rattrapage : toute licence BETA encore sans date (pool non attribué compris).
update public.licenses set expires_at = public.beta_end_at()
 where plan = 'BETA' and expires_at is null;
