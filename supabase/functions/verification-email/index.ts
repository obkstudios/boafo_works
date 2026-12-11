// Supabase Edge Function: sends the "verification approved / rejected" email to a provider.
// Called by the admin console right after admin_review_verification succeeds.
// Email verification and password reset emails are sent by Supabase Auth itself.
//
// Secrets (supabase secrets set ...):
//   RESEND_API_KEY   – API key from resend.com (if missing, the function logs and returns "skipped")
//   EMAIL_FROM       – e.g. "Boafo <no-reply@yourdomain.com>"
//   APP_URL          – e.g. "https://boafo.app"
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  try {
    const { verification_id } = await req.json();
    if (!verification_id) return json({ error: "verification_id required" }, 400);

    // 1. The caller must be an admin (checked with their own JWT)
    const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: isAdmin } = await asCaller.rpc("is_admin");
    if (!isAdmin) return json({ error: "Admins only" }, 403);

    // 2. Look up the decision and the provider's email with the service role
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: v, error } = await admin.from("verifications")
      .select("status, rejection_reason, provider_id").eq("id", verification_id).single();
    if (error || !v) return json({ error: "Verification not found" }, 404);
    if (v.status === "pending") return json({ error: "Not reviewed yet" }, 409);

    const { data: user } = await admin.auth.admin.getUserById(v.provider_id);
    const { data: profile } = await admin.from("profiles").select("full_name").eq("id", v.provider_id).single();
    const email = user?.user?.email;
    if (!email) return json({ error: "No email on file" }, 404);

    const appUrl = Deno.env.get("APP_URL") ?? "";
    const name = profile?.full_name?.split(" ")[0] ?? "there";
    const approved = v.status === "approved";
    const subject = approved ? "You're verified on Boafo" : "Your Boafo verification needs attention";
    const html = approved
      ? `<p>Hi ${escapeHtml(name)},</p><p>Good news – your documents have been checked and your Boafo provider account is <strong>approved</strong>.</p>
         <p>Open the app and switch to <strong>Online</strong> to start receiving job offers.</p><p><a href="${appUrl}/pro">Open Boafo</a></p>`
      : `<p>Hi ${escapeHtml(name)},</p><p>We could not approve your verification yet.</p>
         <p><strong>Reason:</strong> ${escapeHtml(v.rejection_reason ?? "Not given")}</p>
         <p>You can fix this and resubmit in the app.</p><p><a href="${appUrl}/pro/onboarding">Resubmit</a></p>`;

    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) {
      console.log(`[verification-email] RESEND_API_KEY not set – would send "${subject}" to ${email}`);
      return json({ status: "skipped" });
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: Deno.env.get("EMAIL_FROM") ?? "Boafo <onboarding@resend.dev>", to: email, subject, html }),
    });
    if (!res.ok) return json({ error: `Email provider error ${res.status}` }, 502);
    return json({ status: "sent" });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
