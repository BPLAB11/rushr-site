// billing-checkout — opens a Stripe Checkout (subscription) for the signed-in user, or a Stripe
// customer portal session to manage an existing subscription.
//
// POST { action: "checkout", plan_id, lang }  -> { url }   (or { url, portal: true } if already subscribed)
// POST { action: "portal", lang }             -> { url }
//
// Secrets: STRIPE_SECRET_KEY (sk_test_... or sk_live_...)
// Optional: SHOP_SITE_URL (default https://thebackpacklab.com),
//           STRIPE_AUTOMATIC_TAX = "on" once Stripe Tax is set up in the dashboard,
//           STRIPE_TOS = "on" once the terms URL is set in the dashboard (Checkout then shows a required checkbox),
//           INVOICE_FOOTER (default: the VAT exemption notice of a French micro-entreprise; "" for none).
// Deploy with verify_jwt = false: the user's token is checked here (and CORS preflight must pass).
import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = (Deno.env.get("SHOP_SITE_URL") ?? "https://thebackpacklab.com").replace(/\/$/, "");
const ALLOWED_ORIGINS = [SITE, "https://www.thebackpacklab.com", "http://localhost:8123", "http://localhost:8765"];
const SECRET = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const LIVE = SECRET.startsWith("sk_live_") || SECRET.startsWith("rk_live_");
// Mandatory on invoices while BACKPACK LAB is under the VAT franchise (franchise en base).
const FOOTER = Deno.env.get("INVOICE_FOOTER") ?? "TVA non applicable, art. 293 B du CGI";

const stripe = new Stripe(SECRET || "sk_unset", { httpClient: Stripe.createFetchHttpClient() });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

function headers(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : SITE,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}
const reply = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(req) });

async function customerFor(userId: string, email: string): Promise<string> {
  const { data } = await db.from("billing_customers").select("stripe_customer_id, livemode").eq("user_id", userId).maybeSingle();
  const invoice_settings = { footer: FOOTER };
  if (data?.stripe_customer_id && data.livemode === LIVE) {
    await stripe.customers.update(data.stripe_customer_id, { invoice_settings });
    return data.stripe_customer_id;
  }
  const c = await stripe.customers.create({ email, metadata: { user_id: userId }, invoice_settings });
  await db.from("billing_customers").upsert({ user_id: userId, stripe_customer_id: c.id, livemode: LIVE });
  return c.id;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req) });
  if (req.method !== "POST") return reply(req, { error: "method_not_allowed" }, 405);
  if (!SECRET) return reply(req, { error: "billing_not_configured" }, 503);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u } = await db.auth.getUser(token);
  const user = u?.user;
  if (!user?.email) return reply(req, { error: "not_signed_in" }, 401);

  let body: { action?: string; plan_id?: string; lang?: string };
  try { body = await req.json(); } catch { return reply(req, { error: "invalid_json" }, 400); }
  const lang = body.lang === "en" ? "en" : "fr";

  try {
    const customer = await customerFor(user.id, user.email);
    const portal = async () =>
      (await stripe.billingPortal.sessions.create({ customer, return_url: `${SITE}/account#purchases`, locale: lang })).url;

    if (body.action === "portal") return reply(req, { url: await portal() });

    const { data: plan } = await db.from("billing_plans").select("*").eq("id", body.plan_id ?? "").eq("active", true).maybeSingle();
    const price = plan && (LIVE ? plan.stripe_price_id_live : plan.stripe_price_id_test);
    if (!plan || !price) return reply(req, { error: "unknown_plan" }, 400);

    // Already subscribed to this product: manage it instead of paying twice.
    const { data: subs } = await db.from("billing_subscriptions").select("status, plan_id, livemode")
      .eq("user_id", user.id).eq("livemode", LIVE).in("status", ["active", "trialing", "past_due"]);
    if ((subs ?? []).length) return reply(req, { url: await portal(), portal: true });

    const tos = Deno.env.get("STRIPE_TOS") === "on";
    const waiver = lang === "en"
      ? "By subscribing, you ask for immediate access to RUSHR and acknowledge that you lose your 14-day right of withdrawal once the licence is delivered."
      : "En t'abonnant, tu demandes l'accès immédiat à RUSHR et reconnais perdre ton droit de rétractation de 14 jours dès la livraison de la licence.";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      allow_promotion_codes: true,
      billing_address_collection: "required",
      customer_update: { address: "auto", name: "auto" },
      tax_id_collection: { enabled: true },
      automatic_tax: { enabled: Deno.env.get("STRIPE_AUTOMATIC_TAX") === "on" },
      locale: lang,
      metadata: { user_id: user.id, plan_id: plan.id },
      subscription_data: { metadata: { user_id: user.id, plan_id: plan.id } },
      ...(tos
        ? { consent_collection: { terms_of_service: "required" }, custom_text: { terms_of_service_acceptance: { message: waiver } } }
        : { custom_text: { submit: { message: waiver } } }),
      success_url: `${SITE}/account?checkout=success#purchases`,
      cancel_url: `${SITE}/rushr#tarifs`,
    });
    return reply(req, { url: session.url });
  } catch (e) {
    console.error("billing-checkout", e);
    return reply(req, { error: "stripe_error" }, 502);
  }
});
