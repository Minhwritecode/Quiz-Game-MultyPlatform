import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { corsHeaders } from "../_shared/cors.ts";
import { settlement, validPurchaseId } from "./receipt.mjs";

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { ...corsHeaders, "Cache-Control": "no-store" } });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", {headers:corsHeaders});
  if (request.method !== "POST") return reply({ error: "method" }, 405);
  const jwt = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!jwt) return reply({ error: "auth" }, 401);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {data:{user},error} = await admin.auth.getUser(jwt);
    if (error || !user || user.is_anonymous) return reply({ error: "auth" }, 401);
    const mode = Deno.env.get("SAMSUNG_IAP_MODE");
    const testers = (Deno.env.get("SAMSUNG_IAP_TESTERS") || "").split(",").map(t => t.trim());
    if (mode !== "PRODUCTION" && !(mode === "TEST" && testers.includes(user.id))) {
      return reply({ enabled: false });
    }
    const input = await request.json().catch(() => null);
    if (!["status","verify"].includes(input?.action)) return reply({error:"invalid_request"},400);
    const id = user.id;
    const {error: created} = await admin.from("galaxy_accounts")
      .upsert({owner_id:id},{onConflict:"owner_id",ignoreDuplicates:true});
    if (created) throw created;
    const {data:account,error:read} = await admin.from("galaxy_accounts").select("alias").eq("owner_id",id).single();
    if (read || !account) throw read;
    if (input.action === "status") return reply({enabled:true,mode,account:account.alias,owner:id});
    const purchaseId = input.purchaseId;
    if (!validPurchaseId(purchaseId)) return reply({ error: "invalid_purchase" },400);
    const url = new URL("https://iap.samsungapps.com/iap/v6/receipt");
    url.searchParams.set("purchaseID",purchaseId);
    const response = await fetch(url,{signal:AbortSignal.timeout(10000), redirect:"error"});
    if (!response.ok) return reply({error:"verification_unavailable"},503);
    const receipt = await response.json();
    let params;
    try {
      params = settlement(receipt,{owner:id, alias:account.alias, mode, purchaseId});
    } catch {
      return reply({error:"receipt_mismatch"},422);
    }
    const result = await admin.rpc("galaxy_settle",params);
    if (result.error || !result.data) throw result.error;
    return reply({...result.data,owner:id,consumed:params.p_consumed});
  } catch {
    return reply({error:"try_again"},503);
  }
});
