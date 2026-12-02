-- CDC étape 5 : e-mails liés à l'abonnement, envoyés par Resend depuis la base (même clé que la relance beta).
--  1. Confirmation de souscription (support durable) : récapitulatif, lien vers les conditions, accord pour l'accès
--     immédiat et renonciation au droit de rétractation (art. L221-28 13° et L221-13 du Code de la consommation).
--     Envoyée une seule fois par abonnement, dès que Stripe le confirme actif.
--  2. Rappel avant renouvellement (art. L215-1) : entre 1 et 3 mois avant la date anniversaire, une fois par période,
--     pour les abonnements qui vont se renouveler. Tâche quotidienne.

alter table public.billing_subscriptions add column if not exists confirmation_sent_at timestamptz;
alter table public.billing_subscriptions add column if not exists reminder_sent_for timestamptz;
-- Abonnements déjà existants (tests) : pas de confirmation rétroactive.
update public.billing_subscriptions set confirmation_sent_at = coalesce(confirmation_sent_at, created_at);

-- Adresse des conditions de vente des logiciels (page à publier avant la mise en vente).
create or replace function public.billing_terms_url() returns text language sql immutable as
$$ select 'https://thebackpacklab.com/conditions-logiciels' $$;

create or replace function public.billing_fmt_date(p_ts timestamptz, p_lang text) returns text
language sql immutable set search_path = public as $$
  select case when p_lang = 'en'
    then to_char(p_ts at time zone 'Europe/Paris', 'FMMonth FMDD, YYYY')
    else to_char(p_ts at time zone 'Europe/Paris', 'DD/MM/YYYY') end
$$;

create or replace function public.billing_fmt_amount(p_cents integer, p_currency text) returns text
language sql immutable as $$
  select replace(to_char(p_cents / 100.0, 'FM999990.00'), '.00', '') || ' ' ||
         case upper(coalesce(p_currency,'EUR')) when 'EUR' then '€' else upper(p_currency) end
$$;

-- p_kind : 'confirmation' ou 'reminder'.
create or replace function public.render_billing_email_html(
  p_kind text, p_email text, p_plan_fr text, p_plan_en text, p_amount text,
  p_start timestamptz, p_period_end timestamptz)
returns text language plpgsql immutable set search_path = public as $function$
declare
  v_html text;
  v_email text := replace(replace(replace(replace(coalesce(p_email,''),'&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;');
  v_fr text; v_en text;
  v_row text := '<tr><td style="padding:6px 0;font-size:14px;color:#9A9A9E;">%s</td><td style="padding:6px 0;font-size:14px;color:#FFFFFF;text-align:right;">%s</td></tr>';
  v_btn text := '<a href="https://thebackpacklab.com/account#purchases" style="display:block;text-align:center;background:#FF6A00;color:#0B0B0B;text-decoration:none;font-weight:700;font-size:15px;padding:14px 20px;border-radius:10px;">%s</a>';
  v_p text := '<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#D6D6DA;">%s</p>';
  v_h text := '<h1 style="margin:0 0 14px 0;font-size:24px;line-height:1.25;color:#FFFFFF;">%s</h1>';
  v_table text := '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px 0;border-top:1px solid #26262b;border-bottom:1px solid #26262b;">%s</table>';
  v_note text := '<p style="margin:12px 0 0 0;font-size:12px;line-height:1.6;color:#9A9A9E;">%s</p>';
begin
  if p_kind = 'confirmation' then
    v_fr := format(v_h, 'Merci, ton abonnement RUSHR est actif')
      || format(v_p, 'Ta licence est activée sur ton compte <b style="color:#FFFFFF;">' || v_email || '</b>. Ouvre RUSHR et connecte-toi avec ce compte : aucune clé à saisir.')
      || format(v_table,
           format(v_row, 'Formule', p_plan_fr) || format(v_row, 'Prix', p_amount || ' / an')
           || format(v_row, 'Début', billing_fmt_date(p_start,'fr')) || format(v_row, 'Renouvellement automatique le', billing_fmt_date(p_period_end,'fr')))
      || format(v_p, '<b style="color:#FFFFFF;">Accès immédiat et droit de rétractation.</b> Avant de payer, tu as demandé l''accès immédiat à ta licence et reconnu perdre ton droit de rétractation de 14 jours dès sa livraison (article L221-28, 13° du Code de la consommation). Ce message te le confirme.')
      || format(v_p, 'Tu peux résilier à tout moment depuis ton espace client : la licence reste active jusqu''à la fin de la période payée. Ta facture y est aussi disponible. Conditions acceptées : <a href="' || billing_terms_url() || '" style="color:#FF8A3D;">conditions de vente des logiciels</a>.')
      || format(v_btn, 'Ouvrir mon espace client')
      || format(v_note, 'TVA non applicable, art. 293 B du CGI.');
    v_en := format(v_h, 'Thank you, your RUSHR subscription is active')
      || format(v_p, 'Your license is active on your account <b style="color:#FFFFFF;">' || v_email || '</b>. Open RUSHR and sign in with this account: no key to type.')
      || format(v_table,
           format(v_row, 'Plan', p_plan_en) || format(v_row, 'Price', p_amount || ' / year')
           || format(v_row, 'Start', billing_fmt_date(p_start,'en')) || format(v_row, 'Renews automatically on', billing_fmt_date(p_period_end,'en')))
      || format(v_p, '<b style="color:#FFFFFF;">Immediate access and right of withdrawal.</b> Before paying, you asked for immediate access to your license and acknowledged that you lose your 14-day right of withdrawal once it is delivered. This message confirms it.')
      || format(v_p, 'You can cancel anytime from your account: the license stays active until the end of the paid period. Your invoice is there too. Terms you accepted: <a href="' || billing_terms_url() || '" style="color:#FF8A3D;">software terms of sale</a>.')
      || format(v_btn, 'Open my account');
  else
    v_fr := format(v_h, 'Ton abonnement RUSHR se renouvelle le ' || billing_fmt_date(p_period_end,'fr'))
      || format(v_p, 'Ton abonnement annuel sera renouvelé automatiquement le <b style="color:#FFFFFF;">' || billing_fmt_date(p_period_end,'fr') || '</b>, et ta carte sera débitée de <b style="color:#FFFFFF;">' || p_amount || '</b> pour une nouvelle année.')
      || format(v_p, 'Si tu ne souhaites pas le renouveler, tu peux le résilier dès maintenant et jusqu''à cette date depuis ton espace client (Gérer l''abonnement, puis Annuler l''abonnement). RUSHR restera utilisable jusqu''à la fin de la période en cours. Tu n''as rien à faire pour continuer.')
      || format(v_btn, 'Gérer mon abonnement')
      || format(v_note, 'Rappel envoyé conformément à l''article L215-1 du Code de la consommation. Compte : ' || v_email || '. TVA non applicable, art. 293 B du CGI.');
    v_en := format(v_h, 'Your RUSHR subscription renews on ' || billing_fmt_date(p_period_end,'en'))
      || format(v_p, 'Your annual subscription will renew automatically on <b style="color:#FFFFFF;">' || billing_fmt_date(p_period_end,'en') || '</b>, and your card will be charged <b style="color:#FFFFFF;">' || p_amount || '</b> for another year.')
      || format(v_p, 'If you do not want to renew, you can cancel now and until that date from your account (Manage subscription, then Cancel subscription). RUSHR stays usable until the end of the current period. Nothing to do to keep it.')
      || format(v_btn, 'Manage my subscription');
  end if;

  v_html := '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"></head>'
    || '<body style="margin:0;padding:0;background:#0B0B0B;">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0B0B0B;"><tr><td align="center" style="padding:32px 16px;">'
    || '<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#141417;border:1px solid #26262b;border-radius:16px;">'
    || '<tr><td style="padding:32px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;"><div style="font-size:13px;letter-spacing:3px;font-weight:700;color:#FF6A00;">BACKPACK LAB</div><div style="font-size:34px;line-height:1.1;font-weight:800;color:#FFFFFF;margin-top:6px;">RUSHR</div></td></tr>'
    || '<tr><td style="padding:16px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;">' || v_fr || '</td></tr>'
    || '<tr><td style="padding:26px 32px 6px 32px;"><div style="height:1px;background:#26262b;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>'
    || '<tr><td style="padding:16px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;">' || v_en || '</td></tr>'
    || '<tr><td style="padding:24px 32px 32px 32px;font-family:Arial,Helvetica,sans-serif;"><p style="margin:0;font-size:12px;line-height:1.6;color:#6E6E73;">'
    || 'BACKPACK LAB, WILFRID-CALIXTE Enrick EI, SIRET 991 831 884 00010, 21 Rue de Rome, 94140 Alfortville, France. '
    || 'Une question ? Réponds à ce mail ou écris à <a href="mailto:contact@thebackpacklab.com" style="color:#9A9A9E;">contact@thebackpacklab.com</a>. '
    || 'Message lié à ton abonnement, envoyé même sans inscription à la newsletter. / Message about your subscription.<br>'
    || '<a href="https://thebackpacklab.com/privacy" style="color:#9A9A9E;">Confidentialité / Privacy</a> · <a href="https://thebackpacklab.com/legal" style="color:#9A9A9E;">Mentions légales / Legal notice</a></p></td></tr>'
    || '</table></td></tr></table></body></html>';
  return v_html;
end $function$;

-- Envoi d'un e-mail d'abonnement par Resend (file pg_net : part au commit de la transaction).
create or replace function public.billing_send_email(p_kind text, p_to text, p_plan_id text, p_start timestamptz, p_period_end timestamptz)
returns bigint language plpgsql security definer set search_path = public, extensions, vault as $function$
declare
  v_key text; v_plan public.billing_plans; v_subject text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if v_key is null or coalesce(p_to,'') = '' then return null; end if;
  select * into v_plan from public.billing_plans where id = p_plan_id;
  v_subject := case p_kind
    when 'confirmation' then 'Ton abonnement RUSHR est actif / Your RUSHR subscription is active'
    else 'Ton abonnement RUSHR se renouvelle le ' || billing_fmt_date(p_period_end,'fr') || ' / Your RUSHR subscription renews soon' end;
  return net.http_post('https://api.resend.com/emails',
    jsonb_build_object('from', 'Backpack Lab <noreply@thebackpacklab.com>', 'to', lower(p_to),
      'reply_to', 'contact@thebackpacklab.com', 'subject', v_subject,
      'html', public.render_billing_email_html(p_kind, lower(p_to), coalesce(v_plan.label_fr,'Licence annuelle'),
        coalesce(v_plan.label_en,'Annual license'), billing_fmt_amount(coalesce(v_plan.amount_cents,4900), v_plan.currency),
        p_start, p_period_end)),
    '{}'::jsonb,
    jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || v_key),
    timeout_milliseconds := 15000);
end $function$;
revoke all on function public.billing_send_email(text,text,text,timestamptz,timestamptz) from public, anon, authenticated;

-- Confirmation : au premier passage d'un abonnement à un statut actif.
create or replace function public.billing_subscriptions_confirm()
returns trigger language plpgsql security definer set search_path = public as $function$
declare v_email text;
begin
  if new.confirmation_sent_at is null and new.status in ('active','trialing') then
    select email into v_email from auth.users where id = new.user_id;
    perform public.billing_send_email('confirmation', v_email, new.plan_id, now(), new.current_period_end);
    new.confirmation_sent_at := now();
  end if;
  return new;
end $function$;
drop trigger if exists trg_billing_subscriptions_confirm on public.billing_subscriptions;
create trigger trg_billing_subscriptions_confirm before insert or update on public.billing_subscriptions
  for each row execute function public.billing_subscriptions_confirm();

-- Rappel : abonnements qui vont se renouveler dans 30 à 60 jours, pas encore prévenus pour cette échéance.
create or replace function public.billing_send_renewal_reminders()
returns integer language plpgsql security definer set search_path = public as $function$
declare r record; n integer := 0;
begin
  for r in
    select s.stripe_subscription_id, s.plan_id, s.current_period_end, u.email
    from public.billing_subscriptions s join auth.users u on u.id = s.user_id
    where s.status = 'active' and not s.cancel_at_period_end
      and s.current_period_end between now() + interval '30 days' and now() + interval '60 days'
      and s.reminder_sent_for is distinct from s.current_period_end
  loop
    perform public.billing_send_email('reminder', r.email, r.plan_id, null, r.current_period_end);
    update public.billing_subscriptions set reminder_sent_for = r.current_period_end
     where stripe_subscription_id = r.stripe_subscription_id;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public.billing_send_renewal_reminders() from public, anon, authenticated;

select cron.unschedule('billing-renewal-reminders') where exists (select 1 from cron.job where jobname = 'billing-renewal-reminders');
select cron.schedule('billing-renewal-reminders', '0 9 * * *', $$select public.billing_send_renewal_reminders()$$);

-- Durcissement (conseiller de sécurité Supabase).
alter function public.billing_terms_url() set search_path = public;
alter function public.billing_fmt_amount(integer, text) set search_path = public;
revoke all on function public.billing_subscriptions_confirm() from public, anon, authenticated;
revoke all on function public.render_billing_email_html(text,text,text,text,text,timestamptz,timestamptz) from anon, authenticated;
