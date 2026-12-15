# Ops: Vote Health Dashboard

The hidden internal dashboard is at `/pages/ops/<token>/raw-scores.html`. It reads aggregate statistics only and has no public navigation or sitemap entry. The dashboard includes live film rating totals, a head-to-head showdown score, computed insights, a 7/30-day chart, engagement distribution, completed Saturday–Friday weekly comparisons, and a searchable/exportable film performance table.

## Data sources

- `public.ops_film_vote_summary` (including aggregate rating counts)
- `public.ops_voter_film_count_distribution`
- `public.ops_vote_totals`
- `public.ops_votes_by_day_30` (daily zero-filled rows; UTC)
- Existing manifest/catalogue loader, used for released rewrites, ownership and host scores.
- `ops_showdown_summary` Edge Function (private, read-only Rob/Bhav American Psycho counts).

The dashboard keeps showdown votes separate from film ratings, only compares complete weeks, displays no listener average for unrated films, and marks samples below three ratings. Daily raw totals are approximate because the daily SQL averages are rounded; all-time raw totals use the exact rating counts when available. Tracked voters are visitor/device IDs, not proven individuals.

## Private showdown access

The public `cast_showdown_vote` function is unchanged and still requires a vote before revealing results. The Ops score uses a **separate read-only** Edge Function. It requires the normal project anon JWT plus a privately issued, high-entropy code transmitted in the POST body over HTTPS. The recipient enters the code once per tab session; the Lock score button forgets it. The server checks a SHA-256 digest before querying the aggregate counts, and replies with no voter IDs, no raw rows, and no caching. Never place the plaintext code in the repository, website URL, or public-facing JavaScript.

To rotate the code, generate a fresh cryptographically random 18-byte base64url string prefixed by `NCCC-`, calculate its SHA-256 hex digest, replace `ACCESS_DIGEST` in `supabase/functions/ops_showdown_summary/index.ts`, deploy the function with JWT verification enabled and privately issue the new code. Do not change `cast_showdown_vote`.

## Supabase setup for existing aggregate views

Run the existing SQL view files in `ops/sql/` if the corresponding views are missing. Refresh schema cache after view creation. The dashboard expects the live `ops_votes_by_day_30` view to contain a complete daily series for the last 30 days; incomplete date ranges are never treated as complete weekly comparisons.

## Security notes

- The original aggregate dashboard path is obscurity-only, not full access control. The showdown score itself has a server-validated code; the regular aggregate rating views retain the existing access model.
- Keep raw `film_votes` protected by RLS and raw `showdown_votes` protected by RLS and grants. Do not grant raw-row SELECT to public roles. Never expose a service-role key to clients.
- No public navigation, sitemap or robots references to Ops.
- Do not count showdown ballots in film rating totals.

## Rotating the hidden path

Create a new token folder under pages/ops, move raw-scores.html, remove the old path, and redeploy. Share only internally.
