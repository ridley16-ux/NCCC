# Ops: Vote Health Dashboard

The hidden internal dashboard is at `/pages/ops/<token>/raw-scores.html`. It reads aggregate statistics only and has no public navigation or sitemap entry. The dashboard includes live film rating totals, a head-to-head showdown score, computed insights, a 7/30-day chart, engagement distribution, completed Saturday–Friday weekly comparisons, and a searchable/exportable film performance table.

## Data sources

- `public.ops_film_vote_summary` (including aggregate rating counts)
- `public.ops_voter_film_count_distribution`
- `public.ops_vote_totals`
- `public.ops_votes_by_day_30` (daily zero-filled rows; UTC)
- Existing manifest/catalogue loader, used for released rewrites, ownership and host scores.
- `ops_showdown_summary` Edge Function (read-only Rob/Bav American Psycho counts).

The dashboard keeps showdown votes separate from film ratings, only compares complete weeks, displays no listener average for unrated films, and marks samples below three ratings. Daily raw totals are approximate because the daily SQL averages are rounded; all-time raw totals use the exact rating counts when available. Tracked voters are visitor/device IDs, not proven individuals.

## Showdown access

The Ops dashboard loads the score automatically, without a code or casting a vote. The separate `ops_showdown_summary` Edge Function retains project anon JWT verification and returns only aggregate counts for the American Psycho poll; no raw rows, voter IDs, or writes. The normal public `cast_showdown_vote` flow stays unchanged and the public interface continues to hide totals until a visitor votes. The project anon JWT is public, however, so anyone who discovers the Ops endpoint can read the aggregate tally without voting. An unlisted URL is not authentication.

## Supabase setup for existing aggregate views

Run the existing SQL view files in `ops/sql/` if the corresponding views are missing. Refresh schema cache after view creation. The dashboard expects the live `ops_votes_by_day_30` view to contain a complete daily series for the last 30 days; incomplete date ranges are never treated as complete weekly comparisons.

## Security notes

- The aggregate dashboard path is obscurity-only, not full access control. Its aggregate views and showdown tally are readable by callers with the public project anon JWT.
- Keep raw `film_votes` protected by RLS and raw `showdown_votes` protected by RLS and grants. Do not grant raw-row SELECT to public roles. Never expose a service-role key to clients.
- No public navigation, sitemap or robots references to Ops.
- Do not count showdown ballots in film rating totals.

## Rotating the hidden path

Create a new token folder under pages/ops, move raw-scores.html, remove the old path, and redeploy. Share only internally.
