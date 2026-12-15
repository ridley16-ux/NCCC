# NCCC approved editorial tile design

Approved 15 December 2026, based on Rob's selected cinema editorial mockup. Preserve the existing NCCC logo, original tile geometry and the leaderboard as the main film browsing experience.

## Visual language
- Warm cinema-black #151412, self-contained charcoal tiles #23211e, warm cream #f4ead8, muted secondary #c3b9aa, bronze borders #756656 and orange #f28a36.
- Georgia / Times New Roman for film titles, rankings heading, score numbers and navigation; retain existing sans-serif body font and current type sizes except a modest rankings heading emphasis.
- Keep original film tile widths, poster dimensions, score boxes, three rating bars, synopsis, play/transcript and voting slider positions, card spacing and responsive layout.
- Each film remains its own enclosed tile with a thin border and 10px radius. Keep original artwork unchanged. Keep rank orange, muted distinct award labels, solid orange bars and primary buttons; avoid decorative gradients, glows and artificial grain.
- Use the existing logo at its original size, four navigation items (Leaderboard, Awards, Listen, Contact) and underline for active page; no new visible navigation destinations.
- All visual rules belong in assets/css/design-system.css and shared header rules in assets/css/site.css. Do not change JavaScript or database for a visual refresh.

## Guardrails
No homepage intro, duplicate latest-episode feature, extra page or layout changes without explicit approval. Separate Awards stays; SEO film URLs and sitemap stay. Keep vote IDs, scores, filters, player, transcript and showdown behaviour. Check desktop/mobile at 320, 375, 768 and 1280px before approving structural changes. Mockup is a visual reference, not a reason to replace the existing logo or resize tiles.

## Awards presentation
Regular awards are equal-sized poster-led tiles with direct episode links, no decorative emojis, and horizontal poster browsing for joint winners. Fixed It is a separate full-width, scrollable poster collection so every qualifying film stays visible and reachable without making regular awards uneven. Keep all live award rules unchanged.

## Secondary pages
About & Contact, Listen and Awards use a shared `.inner-page` shell and `.inner-page-heading` with left-aligned serif titles, cream text, thin bronze divider, 900px max width and consistent tile padding and section spacing. Rules live in `assets/css/inner-pages.css`, scoped to these pages. Keep the existing content, player, contact actions and Awards 2-column grid with full-width Fixed It collection. Do not change the leaderboard.

About Us and Contact are combined at `/pages/contact.html`. Keep the old About URL as a compatibility redirect; the main navigation and sitemap should not duplicate it. Podcast platform buttons remain on Listen.

Contact uses unframed circular host icons and a latest playable episode tile at the bottom, selected from released rewrites only. Keep this feature off the leaderboard. Avoid em dashes in Contact copy.

Awards update: Box Office Hit (most votes), Box Office Bomb (lowest listener rating, at least 3 votes), and Critically Panned (lowest host score) replace New, Lost the Plot and Consensus Achieved. Shared leaderboard award badges follow the same definitions. Ties in the new categories share the award. Single-winner cards have no count label; regular posters have a 240px maximum width, with Fixed It retaining its collection layout.

Award tiles do not display actual vote counts or scores. Centre the film title vertically and horizontally in the reserved space between poster and episode link; keep consistent tile dimensions.

## Films Reimagined
Rob has explicitly approved a separate story-first discovery feed at /films/. Add Reimagined to the primary navigation without changing the leaderboard tiles. The first feature is a wide cinematic image followed by an editorial headline, hook and reading time; subsequent features are compact image-and-copy rows. The existing canonical writer-version pages show a story-first reading layout, imagined cast, collapsible full plot, real three-part verdict and episode CTA. Keep warm cinema-black, cream and orange; do not add decorative badges, generic marketing copy or a duplicate podcast feed. The complete search-friendly archive remains accessible under the feature feed.
