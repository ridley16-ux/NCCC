# No Context Cinema Club — editorial design system

## Direction

An independent cinema programme and film magazine, not a generic application dashboard. Let the weekly poster artwork and the show's humour provide the personality. The existing NCCC logo, orange and dark cinema palette remain the brand.

## Foundations

The shared tokens and component rules live in `assets/css/design-system.css`; core pages load this after their legacy page styles. `assets/css/site.css` imports it for all existing and future pages, including generated library pages. The library-specific layout lives in `assets/css/film-library.css`.

| Token | Value | Role |
| --- | --- | --- |
| Ink | #141414 | Page background |
| Surface | #1e1d1b | Subtle supporting surfaces |
| Paper | #f3eee4 | Main text |
| Muted | #b9b2a8 | Secondary text |
| Orange | #e48146 | Primary action, active state, links |
| Rule | #49433e | Separators |
| Radius | 3px | Controls and images |

- Headings: Georgia / Times New Roman, bold; body: Arial / Helvetica. System fonts intentionally avoid external font downloads.
- Base spacing: 8px; standard gaps 8, 16, 24, 32px; content width 900px.
- Use line rules and whitespace instead of cards within cards. Avoid gradients, decorative glows, heavy drop shadows, and pill controls.
- One primary filled orange action per section; use outline or text links for secondary actions. Keep focus indicators and accessible button labels.
- Poster artwork must not be tinted or altered by overlays. Rank and award labels belong outside the image. Keep writer labels textual and award categories readable without colour.
- Scores use large tabular numbers and concise labels. Bars use a single solid accent. Only use semantic colours when meaningfully distinguishing state (such as a successful vote).
- Navigation is text-first, with active underline and responsive wrapping. Do not remove existing routes. Do not change vote IDs, score calculations, or release dates for styling.
- New homepage feature is driven by the latest released, non-placeholder rewrite; it must not affect the ranking sort or include future episodes.
- Library pages and Awards use the same typography and colours as the leaderboard. Never add a quiz page without approval.

## Release QA

Check at 320, 375, 768 and 1280px: navigation and search, score label wrapping, rank and rosettes, poster size, latest episode and upcoming release gating, vote sliders, stored votes, showdown dialog, transcript modal, Awards data, old episode player links, library links, keyboard focus, and reduced motion. Confirm no changes to Supabase data or film catalogue.
