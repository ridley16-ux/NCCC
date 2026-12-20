import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

// Aggregate-only score for the unlisted Ops dashboard; the project JWT is still required.
const cors = {
  "Access-Control-Allow-Origin": "https://nocontextcinemaclub.com",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Vary": "Origin",
  "Cache-Control": "no-store"
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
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
