// activate_device — first activation of a device against the caller's license.
// See "RushR — Cahier des charges système de licence à bail signé.md", sections 6-8.
import { createClient } from "npm:@supabase/supabase-js@2";

interface Components {
  guid: string;
  disk: string;
  cpu: string;
}

interface LeasePayload {
  license_id: string;
  device_hash: string;
  components: Components;
  issued_at: number;
  expires_at: number;
  nonce: string;
}

// 30-day lease (cahier des charges, section 10).
const LEASE_DURATION_SECONDS = 30 * 24 * 60 * 60;

const HEX64 = /^[0-9a-f]{64}$/;

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let cachedKey: CryptoKey | null = null;

async function getSigningKey(): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const b64 = Deno.env.get("LEASE_SIGNING_KEY_PKCS8_B64");
  if (!b64) throw new Error("LEASE_SIGNING_KEY_PKCS8_B64 secret is not set");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  cachedKey = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return cachedKey;
}

async function signLease(payload: LeasePayload): Promise<string> {
  const key = await getSigningKey();
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, payloadBytes);
  return `${base64UrlEncode(payloadBytes)}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---- hardware matching (soft, 2 of 3) ----

function parseComponents(raw: unknown): Components | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const guid = String(c.guid ?? "").toLowerCase();
  const disk = String(c.disk ?? "").toLowerCase();
  const cpu = String(c.cpu ?? "").toLowerCase();
  if (!HEX64.test(guid) || !HEX64.test(disk) || !HEX64.test(cpu)) return null;
  return { guid, disk, cpu };
}

// deno-lint-ignore no-explicit-any
function matchScore(row: any, c: Components): number {
  return (row.hw_guid_hash === c.guid ? 1 : 0) +
    (row.hw_disk_hash === c.disk ? 1 : 0) +
    (row.hw_cpu_hash === c.cpu ? 1 : 0);
}

// The known device sharing at least 2 of the 3 hardware components with this machine.
// deno-lint-ignore no-explicit-any
function findSoftMatch(rows: any[], c: Components): any | null {
  let best = null;
  let bestScore = 1;
  for (const r of rows) {
    const s = matchScore(r, c);
    if (s > bestScore) {
      best = r;
      bestScore = s;
    }
  }
  return best;
}

// deno-lint-ignore no-explicit-any
function isOccupying(row: any, nowMs: number): boolean {
  return row.revoked_at === null ||
    (!!row.lease_expires_at && new Date(row.lease_expires_at).getTime() > nowMs);
}

// ---- helpers ----

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// deno-lint-ignore no-explicit-any
async function audit(admin: any, licenseId: string, deviceId: string | null, event: string, req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  await admin.from("license_audit").insert({ license_id: licenseId, device_id: deviceId, event, ip });
}

function isUsableStatus(status: string | null | undefined): boolean {
  const s = (status ?? "").toLowerCase();
  return s === "active" || s === "lifetime";
}

// The license's end date, in ms, for every plan but ADMIN (null = no end).
// deno-lint-ignore no-explicit-any
function licenseEndMs(license: any): number | null {
  if (!license.expires_at || license.plan === "ADMIN") return null;
  const t = new Date(license.expires_at).getTime();
  return Number.isFinite(t) ? t : null;
}

// A BETA lease never outlives the end of the beta, so testers stop on the day, not up to
// 30 days later. Paid licenses keep full 30-day leases: their date moves at each renewal.
// deno-lint-ignore no-explicit-any
function capLease(license: any, expiresAt: number, endMs: number | null): number {
  if (license.plan !== "BETA" || endMs === null) return expiresAt;
  return Math.min(expiresAt, Math.floor(endMs / 1000));
}

// ---- handler ----

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing_authorization" }, 401);

  let body: { components?: unknown; device_label?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const comps = parseComponents(body.components);
  if (!comps) return json({ error: "invalid_components" }, 400);

  const deviceLabel = (body.device_label ?? "").trim().slice(0, 200);
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;

  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) return json({ error: "invalid_token" }, 401);

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: license, error: licenseError } = await admin
    .from("licenses")
    .select("id, status, plan, expires_at, max_devices")
    .eq("user_id", userData.user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (licenseError || !license) return json({ error: "no_license" }, 404);

  if (!isUsableStatus(license.status)) {
    await audit(admin, license.id, null, "denied", req);
    return json({ error: "license_not_active" }, 403);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const endMs = licenseEndMs(license);
  if (endMs !== null && endMs <= nowMs) {
    // Past its end date but not yet marked EXPIRED by the daily job: stop now, not tomorrow.
    await audit(admin, license.id, null, "denied", req);
    return json({ error: "license_expired", lease_expires_at: license.expires_at }, 403);
  }

  const { data: rows } = await admin
    .from("activations")
    .select("id, revoked_at, lease_expires_at, machine_name, last_check_at, hw_guid_hash, hw_disk_hash, hw_cpu_hash")
    .eq("license_id", license.id);

  const knownRows = rows ?? [];
  const matched = findSoftMatch(knownRows, comps);

  // Only a currently-occupied match exempts this call from the capacity check; a known
  // but revoked/expired device has to compete for a slot like a brand new one.
  if (!(matched && isOccupying(matched, nowMs))) {
    const occupied = knownRows.filter((r) => isOccupying(r, nowMs));
    if (occupied.length >= license.max_devices) {
      await audit(admin, license.id, matched?.id ?? null, "denied", req);
      return json({
        error: "device_limit_reached",
        devices: occupied.map((r) => ({ id: r.id, machine_name: r.machine_name, last_check_at: r.last_check_at })),
      }, 409);
    }
  }

  const deviceHash = await sha256Hex(`${comps.guid}|${comps.disk}|${comps.cpu}`);
  const now = Math.floor(nowMs / 1000);
  const expiresAt = capLease(license, now + LEASE_DURATION_SECONDS, endMs);
  const expiresIso = new Date(expiresAt * 1000).toISOString();

  const payload: LeasePayload = {
    license_id: license.id,
    device_hash: deviceHash,
    components: comps,
    issued_at: now,
    expires_at: expiresAt,
    nonce: crypto.randomUUID(),
  };
  const token = await signLease(payload);

  const hwColumns = { device_hash: deviceHash, hw_guid_hash: comps.guid, hw_disk_hash: comps.disk, hw_cpu_hash: comps.cpu };

  let deviceId: string;
  if (matched) {
    deviceId = matched.id;
    await admin
      .from("activations")
      .update({
        ...hwColumns,
        lease_expires_at: expiresIso,
        revoked_at: null,
        last_check_at: nowIso,
        ...(deviceLabel ? { machine_name: deviceLabel } : {}),
      })
      .eq("id", matched.id);
  } else {
    const { data: inserted, error: insertError } = await admin
      .from("activations")
      .insert({
        ...hwColumns,
        license_id: license.id,
        machine_id: deviceHash,
        machine_name: deviceLabel || null,
        activated_at: nowIso,
        last_check_at: nowIso,
        lease_expires_at: expiresIso,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      return json({ error: "activation_failed", detail: insertError?.message }, 500);
    }
    deviceId = inserted.id;
  }

  await audit(admin, license.id, deviceId, "activate", req);
  return json({ lease: token, expires_at: expiresAt });
});
