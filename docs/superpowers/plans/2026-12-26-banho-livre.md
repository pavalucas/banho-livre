# Banho Livre Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Static pt-BR/EN website with a MapLibre map showing INEA bathing-water quality for the city of Rio's beaches (markers + colored beach sub-segments), data refreshed weekly by CI.

**Architecture:** Data lives as JSON/GeoJSON committed to the repo. A weekly GitHub Action scrapes praialimpa.net (INEA's republisher; INEA's own site blocks scripts) and rewrites `data/rio-de-janeiro.json`. An Astro static site joins the bulletin to a human-curated `data/coords.json` at build time and renders the map. No backend, no database, no API keys.

**Tech Stack:** Astro 5 + TypeScript, MapLibre GL JS, CARTO Positron vector basemaps (free, no key), vitest, tsx for scripts, GitHub Actions (cron + Pages deploy).

**Spec:** `docs/superpowers/specs/2026-12-26-banho-livre-design.md` (read both; the plan argues from the spec)

## Global Constraints

- No paid APIs, no API keys required for core use (spec: Constraints).
- Data source of truth is INEA; pipe is `https://praialimpa.net/rio-de-janeiro/rio-de-janeiro/`. Exactly one fetch per weekly run; honest User-Agent header on every request.
- Footer on every page: `Dados: INEA · Via: PraiaLimpa.net`, linked to `inea.rj.gov.br` and `praialimpa.net`.
- Three statuses only: `propria`, `impropria`, `amostragem-nao-realizada`. Any other status string is an error, never a default.
- Portuguese at `/`, English at `/en/`; pt is default. Every page has hreflang links both ways.
- Unmatched bulletin entries are never silently dropped and never break the build (spec: Data pipeline).
- Never paint water quality where INEA made no claim: only sub-segments with an owning point get a status color; gaps are neutral dashed.
- MIT license. All UI copy in pt-BR and en-US.
- Displayed date comes only from the bulletin's `atualizadoEm` — never from build time.

## Review Focus

1. **Unknown status string** from the source (e.g. INEA adds a fourth label) — expect a loud failure, not a wrong-colored pin. Pinned: Task 2 Step 1 test `throws on unknown status`.
2. **praialimpa markup change** breaking the scraper — expect the script to exit non-zero and CI to open an issue, not to ship stale data silently. Pinned: Task 2 Step 1 test `parses every .beach entry` + Task 3 failure step.
3. **Unmatched bulletin entry** (new point or reworded reference) — expect it counted in `unmatched`, rendered in the banner, never dropped. Pinned: Task 4 Step 1 test `flags unmatched entries`.
4. **Missing English translation** for a reference — expect pt fallback in the popup, no crash. Pinned: Task 11 Step 1 test `falls back to pt`.
5. **Segment geometry drifting out of sync** with curated points (a `pontoId` that doesn't exist, or a point with no segment) — expect a build-time test failure. Pinned: Task 8 Step 1 test `every segment matches a curated point and vice versa`.

---

### Task 1: Scaffold Astro project + repo plumbing

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `.gitignore`, `LICENSE`, `README.md`, `vitest.config.ts`, `src/lib/types.ts`

**Interfaces:**
- Produces: types used by every later task, in `src/lib/types.ts`:
```ts
export type Status = 'propria' | 'impropria' | 'amostragem-nao-realizada';
export interface ScrapedPoint { praia: string; referencia: string; status: Status; }
export interface Bulletin { cidade: string; atualizadoEm: string; fonte: string; pontos: ScrapedPoint[]; }
export interface CoordsPoint { id: string; praia: string; referencia: string; lat: number; lng: number; }
export interface CoordsFile { beaches: Record<string, { lat: number; lng: number }>; points: CoordsPoint[]; }
export interface Marker { id: string; praia: string; referencia: string; status: Status; lat: number; lng: number; matchedBy: 'exact' | 'fuzzy'; }
export interface JoinResult { markers: Marker[]; unmatched: ScrapedPoint[]; }
```

- [ ] **Step 1: Scaffold Astro + deps**

`npm create astro@latest . -- --template minimal --no-install --no-git --yes`, then `npm install && npm install -D vitest tsx @types/node`. Add `"test": "vitest run"`, `"build": "astro build"`, `"dev": "astro dev"` scripts. Verify `npm run build` exits 0.

- [ ] **Step 2: Write repo plumbing**

MIT LICENSE (copyright `2026 pavalucas`), `.gitignore` (node_modules, dist, .astro), stub `README.md` (one line: project name + purpose, expanded in Task 13). `vitest.config.ts` with default config including `src/**/*.test.ts`.

- [ ] **Step 3: Verify scaffold**

Run: `npm run build && npm test`
Expected: build succeeds, vitest reports "no tests found" exit... configure `passWithNoTests: true` so this passes now; later tasks' tests override it.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "scaffold Astro project, types, MIT license"
```

### Task 2: Scraper core (parse praialimpa HTML)

**Files:**
- Create: `src/lib/scraper.ts`, `src/lib/scraper.test.ts`, `tests/fixtures/rio-de-janeiro.html`
- Test: `src/lib/scraper.test.ts`

**Interfaces:**
- Produces: `parseBulletin(html: string): Bulletin` — throws on missing "Atualizado em", unknown status, or zero `.beach` entries.

- [ ] **Step 1: Save the live page as fixture, write failing tests**

Fetch `https://praialimpa.net/rio-de-janeiro/rio-de-janeiro/` once with an honest UA and save to `tests/fixtures/rio-de-janeiro.html`. Tests assert, against this fixture:
```ts
const b = parseBulletin(fixtureHtml);
expect(b.pontos).toHaveLength(39);
expect(b.pontos.filter(p => p.status === 'propria')).toHaveLength(18);
expect(b.pontos.filter(p => p.status === 'impropria')).toHaveLength(20);
expect(b.pontos.filter(p => p.status === 'amostragem-nao-realizada')).toHaveLength(1);
expect(b.cidade).toBe('Rio de Janeiro');
expect(b.atualizadoEm).toMatch(/^\d{4}-\d{2}-\d{2}$/);  // parsed from "Atualizado em dd/mm/aaaa"
expect(b.pontos[0]).toEqual({ praia: expect.any(String), referencia: expect.any(String), status: expect.any(String) });
// unknown status → throw
expect(() => parseBulletin(fixtureHtml.replace('Própria', 'Boa'))).toThrow(/unknown status/i);
// no entries → throw
expect(() => parseBulletin('<html></html>')).toThrow(/no .*beach entries|atualizado/i);
```
Counts are pinned from the live page on 2026-12-26 (18/20/1); if the live page differs when saving the fixture, re-pin the test to what the fixture actually contains and note the bulletin date in the fixture filename comment.

- [ ] **Step 2: Run tests, verify failure**

Run: `npm test`
Expected: FAIL — `parseBulletin` not defined.

- [ ] **Step 3: Implement `parseBulletin` in `src/lib/scraper.ts`**

Parse with a lenient HTML approach (regex over `<div class="beach">…</div>` blocks is acceptable — the markup is machine-generated and regular; verify against the fixture). Extract `status` class (`propria|impropria|amostragem-nao-realizada`), beach `name` link text, `location` text, and the section's `Atualizado em dd/mm/aaaa` → ISO date. `fonte: 'INEA via PraiaLimpa.net'`, `cidade: 'Rio de Janeiro'`.

- [ ] **Step 4: Run tests, verify pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "scraper: parse praialimpa city page into Bulletin"
```

### Task 3: Fetch-and-write script (`update-data`)

**Files:**
- Create: `scripts/update-data.ts`, `data/.gitkeep`

**Interfaces:**
- Consumes: `parseBulletin` (Task 2).
- Produces: writes `data/rio-de-janeiro.json` (pretty-printed, 2-space, trailing newline); exits 1 with a one-line stderr message on fetch error, non-200, or parse failure.

- [ ] **Step 1: Implement `scripts/update-data.ts`**

Fetch the URL with header `User-Agent: banholivre/0.1 (+https://github.com/pavalucas/banho-livre)`, one request, 15s timeout. Run `parseBulletin`, write `data/rio-de-janeiro.json`. Any failure: `console.error` one line, `process.exit(1)`.

- [ ] **Step 2: Verify success path**

Run: `npm run update-data && git status --short data/`
Expected: `data/rio-de-janeiro.json` exists and shows as new; content has 39 pontos and today's bulletin date.

- [ ] **Step 3: Verify failure path**

Run: `npm run update-data` after temporarily pointing the URL at `https://inea.rj.gov.br/` (known bot-challenge host).
Expected: exit code 1, one-line error message. Revert the URL.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "update-data script: fetch + scrape + write bulletin JSON"
```

### Task 4: Matching/join (bulletin ↔ curated coordinates)

**Files:**
- Create: `src/lib/matching.ts`, `src/lib/matching.test.ts`

**Interfaces:**
- Consumes: `ScrapedPoint`, `CoordsFile`, `Marker`, `JoinResult` (Task 1).
- Produces: `normalize(s: string): string` (lowercase, NFD strip diacritics, collapse whitespace); `joinBulletin(bulletin: Bulletin, coords: CoordsFile): JoinResult`. Match rule: same normalized praia AND normalized referencia equal → `matchedBy: 'exact'`; else same normalized praia AND normalized edit-similarity of referencia ≥ 0.85 → `matchedBy: 'fuzzy'`; else entry goes to `unmatched`. Markers carry the CoordsPoint's `id`. Also creates `scripts/check-data.ts`: runs `joinBulletin` over the current `data/rio-de-janeiro.json` + `data/coords.json`, prints any unmatched praia+referencia pairs, exits 1 if any exist (CI uses this; see Task 12).

- [ ] **Step 1: Write failing tests**

Cover, with inline fixtures (not the big bulletin): exact match joins and carries the coords `id`; reworded reference ("Em frente à Rua Santa Clara," → "Em frente à Rua Santa Clara") still matches fuzzy; different praia never fuzzy-matches; two entries can't both consume one coords point (each coords point matches at most one bulletin entry, exact wins over fuzzy); unmatched entries returned with their original fields; `normalize` strips accents ("Joana Angélica" → "joana angelica").

- [ ] **Step 2: Run, verify failure** — `npm test` → FAIL, `joinBulletin` not defined.

- [ ] **Step 3: Implement in `src/lib/matching.ts`** — index coords by normalized praia; for each scraped point, exact then similarity pass; edit distance = standard Levenshtein on normalized strings, similarity = `1 - distance/maxLen`.

- [ ] **Step 4: Run, verify pass** — `npm test` → PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "matching: exact + fuzzy join of bulletin to curated coords"`

- [ ] **Step 6: Verify check-data failure path**

Run: `npm run check-data` with a coords entry temporarily renamed.
Expected: exit 1, prints the unmatched praia + referencia pair. Restore the entry.

### Task 5: Curate `data/coords.json` (one-time, with partner review)

**Files:**
- Create: `data/coords.json`, `scripts/geocode.ts`

**Interfaces:**
- Produces: `data/coords.json` matching `CoordsFile`: `beaches` = centroid per praia slug (for future fallback), `points` = one entry per current bulletin point, `id` = `"<praiaSlug>--<refSlug>"` (slugs via `normalize` + spaces→`-`, truncated to ~60 chars), `lat`/`lng` WGS84.

- [ ] **Step 1: Seed from the bulletin**

`scripts/geocode.ts`: read `data/rio-de-janeiro.json`, emit `data/coords.json` with all ids, praia, referencia and `lat`/`lng: null`. For points whose referencia names a street/number, query Nominatim (`https://nominatim.openstreetmap.org/search?format=jsonv2&q=<referencia street>, <praia>, Rio de Janeiro, Brasil`, 1 req/s, honest UA) and write the top result, clamped to within ~2 km of the praia's coastline stretch; descriptive-only points ("canto esquerdo", "centro da praia") get a beach-adjacent estimate placed by hand from OSM. Mark every value `source: 'nominatim' | 'manual'` — **drop this field before commit** (schema stays `CoordsFile`); it's a working note only.

- [ ] **Step 2: Review checkpoint with partner**

Show the partner the 39 seeded coordinates (a quick temporary map or list of lat/lng + reference). Partner confirms or corrects points they know. Iterate until partner accepts. This step cannot be skipped — coordinates are the product's core claim.

- [ ] **Step 3: Validate + commit**

Run: `npm test` (Task 4 tests still pass) and a one-off node check that every bulletin entry matches some coords point with `lat`/`lng` numbers and `unmatched` is empty.
Commit: `git add data/coords.json scripts/geocode.ts && git commit -m "coords: curated coordinates for all 39 collection points"`

### Task 6: Site skeleton with i18n (/, /en/, header, footer)

**Files:**
- Create: `src/pages/index.astro`, `src/pages/en/index.astro`, `src/components/Header.astro`, `src/components/Footer.astro`, `src/i18n/ui.ts`
- Modify: `astro.config.mjs`

**Interfaces:**
- Produces: `src/i18n/ui.ts` — `ui: Record<'pt' | 'en', Record<string, string>>` with keys used by all later tasks (at minimum): `title`, `subtitle`, `updated`, `search`, `filterAll`, `statusPropria`, `statusImpropria`, `statusNa`, `notSampled`, `locate`, `bannerUnmatched`, `credits`, `popupStatus`, `popupRef`, `popupDate`. `astro.config.mjs`: `i18n: { defaultLocale: 'pt', locales: ['pt', 'en'], routing: { prefixDefaultLocale: false } }`, `site: 'https://pavalucas.github.io'`, `base: '/banho-livre'`.

- [ ] **Step 1: Implement config, components, pages**

Header: "Banho Livre", subtitle "Balneabilidade das praias do Rio de Janeiro" (en: "Bathing-water quality of Rio de Janeiro's beaches"), language toggle `PT | EN` linking `/` ↔ `/en/`, choice stored in `localStorage.banholivre-lang` on click. Footer: credits line + link to the data date rendered from `data/rio-de-janeiro.json`'s `atualizadoEm` (imported in page frontmatter, formatted `dd/mm/aaaa`). Both pages `lang="pt-BR"` / `lang="en-US"`, `<title>`, meta description, and mutual hreflang `<link rel="alternate" hreflang>` tags including `x-default` → `/`.

- [ ] **Step 2: Verify build + tags**

Run: `npm run build`
Then verify: `dist/index.html` and `dist/en/index.html` exist; each contains the other's hreflang and the credits string; `dist/index.html` has `lang="pt-BR"`.

- [ ] **Step 3: Commit** — `git add -A && git commit -m "site skeleton: pt/en pages, i18n strings, header/footer"`

### Task 7: Map page with markers + popups

**Files:**
- Create: `src/scripts/map-init.ts`, `src/lib/popup.ts`, `src/lib/popup.test.ts`
- Modify: `src/pages/index.astro`, `src/pages/en/index.astro`

**Interfaces:**
- Consumes: `joinBulletin` (Task 4), `data/rio-de-janeiro.json` + `data/coords.json` imported directly into the bundled script (`import bulletin from '../../data/rio-de-janeiro.json'` — Astro bundles `<script>` tags, so no public/ copy and no fetch).
- Produces: `popupHtml(m: Marker, lang: 'pt' | 'en', atualizadoEm: string): string` — praia name, referencia (Task 11 adds translation), status label + `atualizadoEm` formatted `dd/mm/aaaa`.

- [ ] **Step 1: Write failing test for popup markup**

```ts
expect(popupHtml(m, 'pt', '2026-12-21'))
  .toContain('Copacabana') && ...toContain('Em frente à Rua Santa Clara')
  ... status label 'Própria' ... '21/12/2026';
```
(one assertion block per language; en label `Propria for swimming` is whatever `ui.en.statusPropria` says)

- [ ] **Step 2: Run, verify failure** — `npm test` → FAIL.

- [ ] **Step 3: Implement**

`map-init.ts`: MapLibre map with style `https://basemaps.cartocdn.com/gl/positron-gl-style/style.json`, center on the city (-22.97, -43.18 zoom ~11), attribution includes OSM + CARTO. Run `joinBulletin(bulletin, coords)`; one `maplibregl.Marker` per marker with `color` by status (`#16a34a` própria, `#dc2626` impropria, `#9ca3af` n-a) and a popup using `popupHtml`. Page passes `lang` via `define:vars`. `new maplibregl.NavigationControl()`; map div is full-viewport height minus header.

- [ ] **Step 4: Verify**

Run: `npm test` → PASS; `npm run build` → succeeds; `npm run dev` and open `http://localhost:4321/` — 39 colored markers visible on the map of Rio (spot-check: Ipanema red pins near Arpoador, Barra mix, Prainha/Grumari green in the west).

- [ ] **Step 5: Commit** — `git add -A && git commit -m "map: MapLibre with colored markers and popups"`

### Task 8: Beach sub-segments layer

**Files:**
- Create: `data/beaches.geojson`, `src/lib/segments.ts`, `src/lib/segments.test.ts`
- Modify: `src/scripts/map-init.ts`

**Interfaces:**
- Consumes: markers (Task 7).
- Produces: `data/beaches.geojson` — `FeatureCollection` of LineString features; properties either `{ praia: string, pontoId: string }` (sampled sub-segment; `pontoId` = a `CoordsFile.points[].id`) or `{ praia: string, gap: true }` (unsampled gap). `segmentStyle(props): { color: string; dasharray?: [number, number] }` — status color by joining pontoId→marker status; gap → gray `#9ca3af` dashed `[2, 3]`.

- [ ] **Step 1: Write failing sync test + style test**

```ts
// every segment's pontoId exists in coords.json points, and every coords point owns exactly one segment
// every gap segment's praia matches an existing praia
// segmentStyle returns green for própria, red for imprópria, gray dashed for gap
```

- [ ] **Step 2: Run, verify failure** — `npm test` → FAIL (no geojson yet).

- [ ] **Step 3: Digitize `data/beaches.geojson`**

From OpenStreetMap coastline (load the coastline as reference in the dev map or geojson.io): for each praia, one LineString along the sand per collection point, split at the reference's cross-street where known; gaps between owned stretches as `gap` features. Keep vertices sparse (~5–15 per segment). Praias in scope: all 20 in the bulletin (Arpoador, Barra da Tijuca, Barra de Guaratiba, Botafogo, Copacabana, Diabo, Flamengo, Glória, Grumari, Ipanema, Joatinga, Leme, Pepino, Pontal de Sernambetiba, Prainha, Recreio, São Conrado, Urca, Vermelha, Vidigal).

- [ ] **Step 4: Implement `segmentStyle` + add layer to map**

GeoJSON source `beach-segments` + line layer (`line-width` 4, `line-opacity` 0.8, `line-dasharray` for gaps via a separate layer filtered on `gap`). Status→color joined from markers at runtime (a `pontoId` not in this week's bulletin renders gray).

- [ ] **Step 5: Verify**

Run: `npm test` → PASS; `npm run dev` — colored stretches visible along Copacabana/Ipanema/Barra with dashed gaps between sample points; a beach with mixed statuses shows both colors.

- [ ] **Step 6: Commit** — `git add -A && git commit -m "beach segments: colored sub-segments + neutral gaps"`

### Task 9: Sidebar list — filters, search, map sync

**Files:**
- Create: `src/lib/filters.ts`, `src/lib/filters.test.ts`, `src/components/Sidebar.astro`, `src/scripts/sidebar.ts`
- Modify: `src/pages/index.astro`, `src/pages/en/index.astro`, `src/scripts/map-init.ts`

**Interfaces:**
- Consumes: markers (Task 7).
- Produces: `filterMarkers(markers: Marker[], opts: { status?: Status | 'todos'; query?: string }): Marker[]` — query matches normalized praia OR referencia (substring); status `undefined|'todos'` returns all. Exported DOM contract: each list item `data-point-id="<id>"`; map exposes `window.__banholivre.focusMarker(id)` (centers + opens popup) and `window.__banholivre.onFilter(cb)` — sidebar calls these; no direct DOM coupling between the two scripts.

- [ ] **Step 1: Write failing tests** — status filter each of the three values + todos; query hits praia and referencia and strips accents ("Angélica" finds the Joana Angélica entry); combined status+query ANDs.

- [ ] **Step 2: Run, verify failure** — `npm test` → FAIL.

- [ ] **Step 3: Implement filters + sidebar UI**

Sidebar (left on desktop, bottom sheet on ≤640px): search input, status filter buttons (Todos / Própria / Imprópria / Sem amostragem with color dots), list of markers grouped by praia; click → `focusMarker`; filter change → `onFilter` callback toggles marker visibility + list. List item shows status dot, praia, referencia.

- [ ] **Step 4: Verify**

Run: `npm test` → PASS; `npm run dev` — filter to Própria shows only green list entries and hides red markers; clicking "Copacabana — Rua Santa Clara" flies the map there and opens its popup; mobile viewport (375px) shows the bottom sheet.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "sidebar: search, status filters, map sync"`

### Task 10: Locate button + unmatched banner

**Files:**
- Create: `src/lib/banner.ts`, `src/lib/banner.test.ts`
- Modify: `src/scripts/map-init.ts`, `src/components/MapControls.astro`, both pages

**Interfaces:**
- Consumes: `JoinResult` (Task 4).
- Produces: `bannerText(unmatched: ScrapedPoint[], ui: Record<string, string>): string` — zero unmatched → `''` (no banner); else `ui.bannerUnmatched` with count interpolated, listing unmatched praia names, linking to `https://github.com/pavalucas/banho-livre/issues`.

- [ ] **Step 1: Write failing test** — empty → `''`; two unmatched → contains "2" (or the pt/en plural-correct count) and both praia names.

- [ ] **Step 2: Run, verify failure** — `npm test` → FAIL.

- [ ] **Step 3: Implement**

Banner rendered at page top when `joinBulletin().unmatched.length > 0` (server-side in frontmatter — data is build-time). Locate button (`MapControls.astro`, top-right of map, `ui.locate` = "Minha localização"): on click, `navigator.geolocation.getCurrentPosition` → `map.flyTo` zoom 15; on denial, briefly show `ui.locateDenied` = "Não foi possível obter sua localização" / "Could not get your location".

- [ ] **Step 4: Verify**

Run: `npm test` → PASS; `npm run dev` — banner absent with current data (all points matched after Task 5); temporarily remove a coords entry → banner appears with count and praia name → restore.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "locate button + unmatched-points banner"`

### Task 11: Reference translations (pt → en fallback)

**Files:**
- Create: `data/translations.json`, `src/lib/i18n-references.ts`, `src/lib/i18n-references.test.ts`
- Modify: `src/lib/popup.ts`, `scripts/update-data.ts`

**Interfaces:**
- Consumes: `Marker`, coords `id`s (Task 5).
- Produces: `data/translations.json` — `Record<string, string>` keyed by coords point id, value = English reference. `refText(m: Marker, lang: 'pt' | 'en', translations: Record<string, string>): string` — lang `pt` or missing key → `m.referencia` unchanged; `en` + present key → translation. `scripts/update-data.ts` gains a final check: for any point with no translations key, append `"TODO: <id>"` to a printed list (never fails the run — EN falls back until a contributor fills it).

- [ ] **Step 1: Write failing tests** — pt always returns original; en with key returns translation; en without key returns original without throwing; translations keyed by an id not in coords are ignored.

- [ ] **Step 2: Run, verify failure** — `npm test` → FAIL.

- [ ] **Step 3: Implement helper + wire into popup + seed translations for all 39 ids**

Translate the current references to natural English (street names stay, e.g. "In front of Rua Santa Clara"; descriptive ones translate, e.g. "Left end of the beach"). Write all entries into `data/translations.json`.

- [ ] **Step 4: Verify**

Run: `npm test` → PASS; `npm run build` → succeeds; open `/en/` — popups show English references; `/` unchanged.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "i18n: EN translations for point references with pt fallback"`

### Task 12: CI — weekly data update + Pages deploy

**Files:**
- Create: `.github/workflows/update-data.yml`, `.github/workflows/deploy.yml`

**Interfaces:**
- Consumes: `npm run update-data`, `npm test`, build (Tasks 3, 6).

- [ ] **Step 1: Write `update-data.yml`**

```yaml
name: update-data
on:
  schedule: [{ cron: '0 12 * * 1' }]   # Mondays 09:00 BRT
  workflow_dispatch: {}
permissions: { contents: write, issues: write }
jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run update-data
      - run: npm run check-data   # exits 1 on unmatched (Task 4)
      - name: Commit if changed
        run: |
          git diff --quiet data/ || (git config user.name "banho-livre-bot" &&
          git config user.email "bot@banholivre" && git add data/ &&
          git commit -m "dados: boletim $(date -u +%F)" && git push)
      - name: Open issue on failure
        if: failure()
        uses: actions/github-script@v7
        with:
          script: | # create-or-update issue "Atualização manual necessária" with the job URL and step name
```

- [ ] **Step 2: Wire failure path into CI** — the workflow's `if: failure()` branch catches both a failed `update-data` (scrape/markup break) and a failed `check-data` (unmatched points) into the same create-or-update issue step. Add `"check-data": "tsx scripts/check-data.ts"` to package.json scripts if not already present.

- [ ] **Step 3: Write `deploy.yml`**

`on: push: branches: [main]` + `workflow_dispatch`; Astro's official `withastro/action@v3` build, then `actions/deploy-pages@v4` (pages: write, id-token: write permissions).

- [ ] **Step 4: Verify workflows locally as far as possible**

Run: `npm run update-data && npm test && npm run build` — the exact sequence CI runs, green end-to-end. YAML sanity: `npx action-validator .github/workflows/*.yml` (or `gh workflow view` after push).

- [ ] **Step 5: Commit** — `git add -A && git commit -m "ci: weekly data update with failure-issue + Pages deploy"`

### Task 13: Finalize — README/CONTRIBUTING/templates, deploy, browser check

**Files:**
- Create: `README.md` (full rewrite), `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/wrong-location.yml`, `.github/ISSUE_TEMPLATE/wrong-status.yml`, `.github/ISSUE_TEMPLATE/config.yml`
- Modify: `README.md`

- [ ] **Step 1: Write the open-source docs**

README (pt first, short en section): what it is, screenshot, data source + ethics (one fetch/week, INEA credited), how to fix a marker (edit `data/coords.json`, PR), how to fix a translation (`data/translations.json`), local dev (`npm i && npm run dev`), how data updates (cron → JSON → Pages). CONTRIBUTING: the two easy first-PR paths (coords, translations), review expectations. Issue templates: `wrong-location` (fields: point/praia, correct location, reference link), `wrong-status` (fields: point, expected, INEA bulletin link).

- [ ] **Step 2: Full local verification before push**

Run: `npm test && npm run update-data && npm run build`
Expected: all green. Run `npm run preview` and check `/`, `/en/`, markers, segments, filters, popups, locate, banner absence, footer credits — in a real browser, both languages, and a 375px viewport.

- [ ] **Step 3: Push and confirm deploy**

```bash
git push origin main
```
Then verify: `gh run list` shows `deploy` succeed; open `https://pavalucas.github.io/banho-livre/` and re-check the same list on the live URL; confirm `gh schedule` appears for `update-data` (`gh workflow view update-data --yaml`).

- [ ] **Step 4: Final commit + tag**

```bash
git add -A && git commit -m "docs: README, CONTRIBUTING, issue templates" && git push
git tag v0.1.0 && git push origin v0.1.0
```
