# Banho Livre — Design

**Date:** 2026-12-26
**Status:** approved for planning (pending builder check)

## Intent and why

INEA (the Rio state environmental agency) publishes a weekly bathing-water
quality bulletin ("balneabilidade") for the city of Rio's beaches. The bulletin
— and the best-known republisher, praialimpa.net — describes each collection
point by street reference: "Em frente à Rua Rita Ludolf", "Canto esquerdo da
praia". That language works for the analyst who walked the beach, but fails for
the two people the site serves:

- a **carioca** who knows the beach by its postos and landmarks, not street names
- a **visitor** who doesn't know the city's street grid at all

**Banho Livre** is the translator: it takes those street references and puts
them on a map, by beach, in Portuguese and English, so anyone can answer
"I'm at Posto 9 in Ipanema — can I swim?" in about five seconds.

Success looks like: a visitor opens the site on their phone at the beach,
finds their location on the map, and sees a green or red answer with the date
of the analysis.

## Goals

- Interactive map (city of Rio de Janeiro) showing every INEA collection point
  for the current weekly bulletin.
- Clean/unclean readable at a glance: colored markers AND a colored line along
  each beach so a beach with a clean stretch and a dirty stretch shows both.
- Portuguese by default, English toggle (`/en/`), SEO-correct per language.
- Weekly automatic data refresh with no human in the loop when things are fine,
  and a clear human-in-the-loop path when they aren't.
- Fully open source, structured so community contributions are easy —
  especially fixing marker coordinates and translations.

## Non-goals (v1)

- Other cities or the whole state (the data model must not *prevent* them, but
  v1 ships city-of-Rio data only).
- Historical data, trends, raw bacteria measurements (enterococci counts).
- Accounts, comments, user-generated reports (contributors use GitHub issues).
- A native app.

## Anti-goals (what would make this a failure even if it works)

- Looking like a review/recommendation site. This is official water-quality
  data, presented neutrally. No star ratings, no "best beach" language.
- Misrepresenting the data: every marker must show INEA's original reference
  text and the analysis date. "Própria" always means *INEA said própria on
  <date>*, nothing stronger.
- Floating-point trust: never imply the data is fresher than it is. The
  "atualizado em" date is prominent.

## Constraints

- No paid APIs, no API keys required for core use.
- INEA's site blocks scripted fetches (verified 2026-12-26: all URLs return a
  bot-challenge response to plain HTTP clients). Direct scraping of INEA is
  not viable without a headless browser.
- praialimpa.net (verified accessible and well-structured) republishes INEA's
  bulletin as static HTML with regular markup:
  `<div class="beach"><div class="status propria|impropria">…</div><div class="name">…</div><div class="location">…</div></div>`.
- Update cadence: INEA publishes roughly weekly; praialimpa updates within a
  day. The site is at most ~1 week stale by design, and always shows the date.

## Approaches considered

1. **Scrape INEA directly (headless browser in CI).** Rejected: bot protection
   makes it fragile and heavy; a silent break would go unnoticed for weeks.
2. **Markers only, no beach lines.** Simplest possible v1, but doesn't answer
   "which stretch of Barra is clean?" — the partner explicitly chose
   markers + segments.
3. **Beach polygons shaded by status.** Prettier, heaviest to digitize; overkill
   for v1. Noted as possible v2.
4. **Chosen: weekly cron → praialimpa.net → curated coordinates → static site
   with markers + beach segment lines.** Fastest reliable pipe to the truth
   (INEA), with a human fallback if the pipe breaks.

## Data pipeline (decided)

- **Scraper** (script in repo, run by GitHub Action weekly, Monday morning):
  fetches `praialimpa.net/rio-de-janeiro/rio-de-janeiro/` and produces
  `data/rio-de-janeiro.json`:
  ```json
  { "cidade": "Rio de Janeiro", "atualizadoEm": "2026-12-21",
    "fonte": "INEA via PraiaLimpa.net",
    "pontos": [ { "id": "…", "praia": "Copacabana",
                  "referencia": "Em frente à Rua Santa Clara",
                  "status": "propria" } ] }
  ```
  Notes verified against the live source (2026-12-26):
  - That URL is exactly the city-of-Rio municipality page; every entry is a
    city beach (Arpoador → Vidigal). No filtering needed. Other regions of the
    state live on sibling pages — good for future expansion.
  - Three statuses exist in the source: `propria`, `impropria` and
    `amostragem-nao-realizada` (sampling not performed) — the last is the
    gray marker. 18 / 20 / 1 on the current page.
  - The bulletin date is city-wide (one "Atualizado em" per section). The
    popup renders that global date; the schema keeps an optional per-point
    date field for future sources that have one.
- **Coordinates** live in a separate curated `data/coords.json`, keyed by a
  stable point id the builder designs (must survive reference-text tweaks).
  One-time geocoding pass with human review; community-fixable thereafter.
- **Matching scraped entries to ids:** `coords.json` stores the point's
  praia + current known reference text. The matcher tries a normalized exact
  match (slugified praia + normalized reference), then a fuzzy fallback
  (normalized edit-distance threshold) so INEA's comma-level edits still map.
  A matched-by-fuzzy entry is flagged for human confirmation of the new
  reference text in `coords.json`.
- **Unmatched entries are never silently dropped and never break the build:**
  the point ships without a marker, the site shows a small banner ("N ponto(s)
  aguardando localização") linking to the open issue, and the workflow
  opens/updates a GitHub issue to geocode it. Same path for a failed scrape
  (site keeps the last good data with its date).
- **Translations:** a committed `data/translations.json` (no build-time
  generation — no API keys). Missing English entries fall back to the original
  Portuguese reference text until a contributor adds them; adding the EN entry
  is part of the weekly data PR when new points appear.
- **On scrape failure / schema change:** the workflow opens a GitHub issue on
  the repo ("manual update needed") with instructions to read INEA's PDF. The
  site keeps showing the last good data with its date — never silently wrong.
- **Ethics:** one request per week, honest user-agent, INEA credited as the
  data source and PraiaLimpa.net as the pipe in the footer of every page.
- A friendly email to the PraiaLimpa author (open-source dev) is worth sending
  when the site exists, but nothing depends on it.

## Site (decided)

- **Stack:** Astro static site (builder's call on exact tooling within Astro),
  deployed to GitHub Pages (free, fits the Actions cron). Data is JSON in the
  repo; no backend, no database.
- **i18n:** pt-BR at `/`, English at `/en/`, hreflang tags both ways, toggle in
  the header, choice remembered in localStorage. Default: Portuguese.
- **Map:** MapLibre GL JS with a free basemap (builder's call: CARTO/OSM with
  proper attribution; no key-gated providers for core use).
- **Markers:** green = própria, red = imprópria, gray = no analysis. Popup
  shows: beach name, INEA's original reference (both languages), a
  human-readable location hint, status + analysis date.
- **Beach segments:** one-time digitized GeoJSON (`data/beaches.geojson`)
  with **one sub-segment per collection point**, bounded by the point's
  reference description (e.g. a cross-street). Only sampled sub-segments get
  the status color; gaps between them render as a neutral dashed line labeled
  "não amostrado" (not sampled). Beach shapes are stable; statuses are
  re-colored every week from JSON. Rule of thumb: never paint water quality
  where INEA made no claim (this is the anti-goal made visual).
- **List sidebar synced with the map:** filter by status and beach, search;
  clicking a list item centers the map. Mobile-first: on small screens the map
  is the hero and the list is a bottom sheet.
- **"Minha localização" button** (my call): browser geolocation on tap,
  centers the map on the visitor — the success story ("visitor opens the site
  on their phone at the beach") is literal, and the button is cheap.
- **Header:** "Banho Livre — Balneabilidade das praias do Rio de Janeiro" +
  last-updated date. Footer: INEA + PraiaLimpa credits.

## Open source (decided)

- MIT license. README (pt + en), CONTRIBUTING guide, issue templates:
  "wrong marker location", "wrong status / data error". The curated JSON files
  (`coords.json`, translations) are the intended easy first PRs.
- Translations of point descriptions: machine-translated at build time into a
  repo file, curated over time by contributors.

## Partner actions (outside the build)

- Register `banholivre.com.br` and/or `banholivre.app` (both verified free) —
  not blocking; the site can launch on GitHub Pages first.

## Left to the builder

- Exact point-id/keying scheme (must survive reference-text changes).
- Astro i18n mechanics, component structure, CSS approach.
- Basemap style and tile source within the free/no-key constraint.
- The geocoding pass and digitizing workflow for `beaches.geojson`.
- CI details: cron schedule, PR-vs-direct-commit choice, failure alerting.
