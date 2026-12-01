// billing-webhook — Stripe events. The only place where a payment turns into a licence (CDC: server-side
// confirmation, never the browser return).
//
// Events to enable on the Stripe endpoint:
//   checkout.session.completed, customer.subscription.created, customer.subscription.updated,
//   customer.subscription.deleted, invoice.paid, invoice.payment_failed, invoice.finalized
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (whsec_... of this endpoint)
// Deploy with verify_jwt = false (Stripe signs the request; the signature is checked here).
import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "sk_unset", { httpClient: Stripe.createFetchHttpClient() });
const crypto = Stripe.createSubtleCryptoProvider();
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const toIso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);
const idOf = (x: unknown) => (typeof x === "string" ? x : (x as { id?: string } | null)?.id ?? null);

async function userForCustomer(customerId: string | null, hint?: string | null): Promise<string | null> {
  if (hint) return hint;
  if (!customerId) return null;
  const { data } = await db.from("billing_customers").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
  return data?.user_id ?? null;
}

async function planForPrice(priceId: string | null, hint?: string | null): Promise<string | null> {
  if (hint) return hint;
  if (!priceId) return null;
  const { data } = await db.from("billing_plans").select("id")
    .or(`stripe_price_id_test.eq.${priceId},stripe_price_id_live.eq.${priceId}`).maybeSingle();
  return data?.id ?? null;
}

async function applySubscription(sub: Stripe.Subscription) {
  const item = sub.items?.data?.[0];
  const userId = await userForCustomer(idOf(sub.customer), sub.metadata?.user_id);
  const planId = await planForPrice(item?.price?.id ?? null, sub.metadata?.plan_id);
  if (!userId || !planId) throw new Error(`cannot map subscription ${sub.id} (user ${userId}, plan ${planId})`);
  // current_period_end lives on the item in recent API versions, on the subscription in older ones.
  // deno-lint-ignore no-explicit-any
  const periodEnd = (item as any)?.current_period_end ?? (sub as any).current_period_end;
  const { error } = await db.rpc("service_billing_apply_subscription", {
    p_user_id: userId, p_subscription_id: sub.id, p_plan_id: planId, p_status: sub.status,
    p_period_end: toIso(periodEnd), p_cancel_at_period_end: !!sub.cancel_at_period_end, p_livemode: sub.livemode,
  });
  if (error) throw error;
}

async function saveInvoice(inv: Stripe.Invoice) {
  const userId = await userForCustomer(idOf(inv.customer));
  if (!userId) return;
  // deno-lint-ignore no-explicit-any
  const subId = idOf((inv as any).subscription) ?? idOf((inv as any).parent?.subscription_details?.subscription);
  // deno-lint-ignore no-explicit-any
  const tax = (inv as any).tax ?? ((inv as any).total_taxes ?? []).reduce((a: number, t: any) => a + (t.amount ?? 0), 0);
  const { error } = await db.from("billing_invoices").upsert({
    stripe_invoice_id: inv.id, user_id: userId, stripe_subscription_id: subId, number: inv.number, status: inv.status,
    amount_paid: inv.amount_paid, amount_tax: tax ?? null, currency: (inv.currency ?? "eur").toUpperCase(),
    hosted_invoice_url: inv.hosted_invoice_url, invoice_pdf: inv.invoice_pdf, livemode: inv.livemode,
    created_at: toIso(inv.created),
  });
  if (error) throw error;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  const sig = req.headers.get("Stripe-Signature") ?? "";
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(raw, sig, Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "", undefined, crypto);
  } catch {
    return new Response("bad_signature", { status: 400 });
  }

  const { data: seen } = await db.from("billing_events").select("id").eq("id", event.id).maybeSingle();
  if (seen) return new Response("ok", { status: 200 });

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.mode === "subscription" && s.subscription) {
          const customer = idOf(s.customer);
          if (customer && s.client_reference_id) {
            await db.from("billing_customers").upsert({ user_id: s.client_reference_id, stripe_customer_id: customer, livemode: s.livemode });
          }
          await applySubscription(await stripe.subscriptions.retrieve(idOf(s.subscription)!));
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        // Re-read it: events can arrive out of order, the API has the current state.
        await applySubscription(await stripe.subscriptions.retrieve((event.data.object as Stripe.Subscription).id));
        break;
      case "invoice.paid":
      case "invoice.payment_failed":
      case "invoice.finalized":
        await saveInvoice(event.data.object as Stripe.Invoice);
        break;
    }
  } catch (e) {
    console.error("billing-webhook", event.type, event.id, e);
    return new Response("error", { status: 500 }); // Stripe retries
  }

  await db.from("billing_events").insert({ id: event.id, type: event.type });
  return new Response("ok", { status: 200 });
});
