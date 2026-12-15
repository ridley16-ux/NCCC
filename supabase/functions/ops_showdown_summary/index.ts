import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

// A high-entropy access code is issued privately; only its SHA-256 digest is stored.
// Rotate by generating a fresh random code and redeploying this digest.
const ACCESS_DIGEST = "43b34d4d03368771ba57a3eaa53bad8bc004ee100cd14d3037521aa70dcb132d";
const cors = {
  "Access-Control-Allow-Origin": "https://nocontextcinemaclub.com",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Vary": "Origin",
  "Cache-Control": "no-store"
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
async function validCode(value: unknown): Promise<boolean> {
  if (typeof value !== "string" || !/^NCCC-[A-Za-z0-9_-]{24}$/.test(value)) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const expected = ACCESS_DIGEST.match(/../g)!.map(x => parseInt(x, 16));
  let mismatch = bytes.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) mismatch |= bytes[i] ^ expected[i];
  return mismatch === 0;
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const body = await req.json();
    if (!(await validCode(body?.code))) return reply({ error: "Invalid Ops access code" }, 403);
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY");
    if (!url || !key) return reply({ error: "Score unavailable" }, 503);
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const results = await Promise.all(["rob", "bhav"].map(choice =>
      db.from("showdown_votes").select("choice", { count: "exact", head: true })
        .eq("poll_id", "american-psycho").eq("choice", choice)
    ));
    if (results.some(r => r.error || !Number.isInteger(r.count))) return reply({ error: "Score unavailable" }, 503);
    const rob = results[0].count!, bhav = results[1].count!;
    return reply({ rob, bhav, total: rob + bhav, checked_at: new Date().toISOString() });
  } catch {
    return reply({ error: "Score unavailable" }, 400);
  }
});
