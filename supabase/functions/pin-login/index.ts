import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MANAGER_EMAIL = "manager@staypal.local";
const PIN_PREFIX = "5791";

function getExpectedIstPin(now = new Date()): string {
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
  }).format(now);
  return `${PIN_PREFIX}${day}`;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const payload = (await req.json().catch(() => ({}))) as { pin?: unknown };
    const pin = typeof payload.pin === "string" ? payload.pin.trim() : "";

    if (!/^\d{6}$/.test(pin)) {
      return jsonResponse({ error: "Enter a valid 6-digit PIN." }, 400);
    }

    const expectedPin = getExpectedIstPin();
    if (pin !== expectedPin) {
      return jsonResponse({ error: "Invalid manager PIN." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const publishableKeysRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    let publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!publicKey && publishableKeysRaw) {
      try {
        const parsed = JSON.parse(publishableKeysRaw) as Record<string, string>;
        publicKey = parsed.default ?? "";
      } catch {
        // ignore parse failure
      }
    }

    if (!supabaseUrl || !serviceRoleKey || !publicKey) {
      return jsonResponse(
        { error: "Supabase Edge Function environment is not configured." },
        500
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    let linkResult = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: MANAGER_EMAIL,
    });

    if (linkResult.error) {
      const createRes = await adminClient.auth.admin.createUser({
        email: MANAGER_EMAIL,
        email_confirm: true,
        app_metadata: { role: "pg_manager" },
        user_metadata: { display_name: "PG Admin / Manager" },
      });
      if (
        createRes.error &&
        !createRes.error.message.toLowerCase().includes("already")
      ) {
        return jsonResponse({ error: createRes.error.message }, 500);
      }

      linkResult = await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email: MANAGER_EMAIL,
      });
    }

    const hashedToken = linkResult.data?.properties?.hashed_token;
    if (linkResult.error || !hashedToken) {
      return jsonResponse(
        { error: linkResult.error?.message || "Failed to initiate manager session." },
        500
      );
    }

    const publicClient = createClient(supabaseUrl, publicKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: verifyData, error: verifyErr } = await publicClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: "email",
    });

    if (verifyErr || !verifyData.session) {
      return jsonResponse(
        { error: verifyErr?.message || "Failed to issue manager session." },
        500
      );
    }

    return jsonResponse({
      session: {
        access_token: verifyData.session.access_token,
        refresh_token: verifyData.session.refresh_token,
      },
      user: {
        id: verifyData.user?.id,
        email: verifyData.user?.email ?? MANAGER_EMAIL,
        role: "PG Admin / Manager",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected error";
    return jsonResponse({ error: message }, 500);
  }
});
