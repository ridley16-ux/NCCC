import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://nocontextcinemaclub.com",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Vary": "Origin",
  "Cache-Control": "no-store"
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({error:"Method not allowed"}, 405);
  try {
    const { visitor_id, choice, action } = await req.json();
    const readOnly = action === "results";
    if (typeof visitor_id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(visitor_id) || (!readOnly && !["rob","bhav"].includes(choice))) return reply({error:"Invalid vote"}, 400);
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY");
    if (!url || !key) return reply({error:"Voting unavailable"}, 503);
    const db = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false}});
    const {error} = readOnly ? {error:null} : await db.from("showdown_votes").insert({poll_id:"american-psycho",visitor_id,choice});
    if (error && error.code !== "23505") {
      console.error("showdown vote insert", error.code);
      return reply({error:"Vote could not be saved"}, 500);
    }
    const {data, error: readError} = await db.from("showdown_votes").select("choice").eq("poll_id","american-psycho").eq("visitor_id",visitor_id).single();
    if (readError || !data) return reply({error:"Vote could not be confirmed"}, readOnly ? 403 : 500);
    const counts = await Promise.all(["rob","bhav"].map(candidate =>
      db.from("showdown_votes").select("choice",{count:"exact",head:true}).eq("poll_id","american-psycho").eq("choice",candidate)
    ));
    const [rob,bhav] = counts.map(row => row.error ? null : row.count);
    const results = rob !== null && bhav !== null && rob+bhav>0 ? {rob,bhav,total:rob+bhav} : null;
    return reply({choice:data.choice, already_voted:readOnly || !!error, results});
  } catch {
    return reply({error:"Vote could not be saved"}, 400);
  }
});
