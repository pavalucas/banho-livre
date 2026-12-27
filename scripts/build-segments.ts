import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { distKm, project, type Node } from '../src/lib/geo';
import type { CoordsFile } from '../src/lib/types';

const KCOS = 111.32 * Math.cos((-23 * Math.PI) / 180); // km per degree lng at Rio's latitude
const KY = 110.54; // km per degree lat

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BBOX = '(-23.10,-43.60,-22.89,-43.10)';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function overpass(query: string): Promise<{ elements: unknown[] }> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const endpoint = attempt % 2 === 1
      ? 'https://overpass-api.de/api/interpreter'
      : 'https://overpass.kumi.systems/api/interpreter';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'User-Agent': 'banholivre/0.1 (+https://github.com/pavalucas/banho-livre)' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) return res.json();
      console.log(`  (HTTP ${res.status}, backing off ${20 * attempt}s)`);
      await sleep(20_000 * attempt);
    } catch (err) {
      console.log(`  (${err instanceof Error ? err.message : err}, backing off ${20 * attempt}s)`);
      await sleep(20_000 * attempt);
    }
  }
  throw new Error('Overpass failed after retries');
}

/** OSM coastline (the real waterline — sea-land boundary, no inland returns), cached in /tmp */
async function fetchCoastline(): Promise<Node[]> {
  const cache = '/tmp/banho-livre-coastline.json';
  try {
    const cached = JSON.parse(await readFile(cache, 'utf-8')) as Node[];
    if (cached.length > 1000) {
      console.log(`coastline: ${cached.length} nodes (cached)`);
      return cached;
    }
  } catch { /* no cache */ }
  const q = `[out:json][timeout:120];way["natural"="coastline"]${BBOX};out geom;`;
  const json = await overpass(q) as {
    elements: { geometry?: { lat: number; lon: number }[] }[];
  };
  const nodes: Node[] = [];
  for (const el of json.elements) {
    for (const g of el.geometry ?? []) nodes.push({ lat: g.lat, lng: g.lon });
  }
  await writeFile(cache, JSON.stringify(nodes));
  console.log(`coastline: ${nodes.length} nodes`);
  return nodes;
}

/**
 * Waterline path between a and b: coastline nodes within the corridor, ordered
 * along the chord, with the point itself inserted (the marker must sit on the line).
 * The corridor scales with the chord: a fixed radius would swallow unrelated
 * coastline (lagoons, islands) when the chord is short.
 */
function waterlinePath(a: Node, b: Node, coastline: Node[], own: Node): number[][] {
  const chordKm = distKm(a, b);
  const corridorKm = Math.min(0.8, Math.max(0.12, 0.3 * chordKm));
  const inside = coastline
    .map((n) => ({ n, ...project(n, a, b) }))
    .filter((x) => x.distKm <= corridorKm)
    .sort((x, y) => x.t - y.t);
  const path: Node[] = [a, ...inside.map((x) => x.n), b];
  path.push(own);
  // sort by t (recomputed against the chord)
  const withT = path.map((n) => ({ n, t: project(n, a, b).t, d: project(n, a, b).distKm }))
    .sort((x, y) => x.t - y.t);
  // perpendicular excursions at near-equal t (canal mouths, piers): drop the
  // node that deviates farther from the chord when its neighbor is close in t
  const trimmed: typeof withT = [];
  for (const x of withT) {
    const prev = trimmed[trimmed.length - 1];
    if (prev && Math.abs(x.t - prev.t) < 0.02 && distKm(prev.n, x.n) > 0.15) {
      if (x.d <= prev.d) trimmed.pop();
      else continue;
    }
    trimmed.push(x);
  }
  const out: Node[] = [];
  for (const x of trimmed) {
    if (out.length === 0 || distKm(out[out.length - 1], x.n) > 0.02) out.push(x.n);
  }
  return toCoords(downsample(trimHops(out), 20));
}

/** drop canal-mouth crossings: keep the longest run of hops shorter than ~400m */
function trimHops(nodes: Node[], maxHopKm = 0.4): Node[] {
  let bestStart = 0;
  let bestLen = 0;
  let start = 0;
  for (let i = 1; i <= nodes.length; i++) {
    const jump = i === nodes.length || distKm(nodes[i], nodes[i - 1]) > maxHopKm;
    if (jump) {
      const len = i - start;
      if (len > bestLen) { bestLen = len; bestStart = start; }
      start = i;
    }
  }
  const run = nodes.slice(bestStart, bestStart + bestLen);
  return run.length >= 2 ? run : nodes;
}

function toCoords(nodes: Node[]): number[][] {
  return nodes.map((n) => [n.lng, n.lat]);
}

/** keep vertices sparse: at most `max` per path */
function downsample(nodes: Node[], max: number): Node[] {
  if (nodes.length <= max) return nodes;
  const step = Math.max(1, Math.floor(nodes.length / max));
  const out: Node[] = [];
  for (let i = 0; i < nodes.length; i += step) out.push(nodes[i]);
  if (out[out.length - 1] !== nodes[nodes.length - 1]) out.push(nodes[nodes.length - 1]);
  return out;
}

function midpoint(a: Node, b: Node): Node {
  return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
}

/** segment endpoint: 20% of the way from boundary b toward the point (shrink toward own point) */
function toward(b: Node, p: Node): Node {
  return { lat: b.lat + 0.2 * (p.lat - b.lat), lng: b.lng + 0.2 * (p.lng - b.lng) };
}

const SHRINK = 0.2;
const DEFAULT_HALF = 0.003; // ~330m for single-point / zero-spread praias

async function main(): Promise<void> {
  const coords = JSON.parse(await readFile(join(ROOT, 'data', 'coords.json'), 'utf-8')) as CoordsFile;
  const coastline = await fetchCoastline();

  const byPraia = new Map<string, CoordsFile['points']>();
  for (const p of coords.points) {
    if (!byPraia.has(p.praia)) byPraia.set(p.praia, []);
    byPraia.get(p.praia)!.push(p);
  }

  const features: {
    properties: Record<string, unknown>;
    geometry: { type: 'LineString'; coordinates: number[][] };
  }[] = [];

  for (const [praia, points] of byPraia) {
    // sort alongshore: PCA axis of the points themselves (they lie along the beach)
    let dir: Node = { lng: 1, lat: 0 };
    if (points.length >= 2) {
      const meanLng = points.reduce((s, p) => s + p.lng, 0) / points.length;
      const meanLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
      let sxx = 0, syy = 0, sxy = 0;
      for (const p of points) {
        const x = (p.lng - meanLng) * KCOS, y = p.lat - meanLat;
        sxx += x * x; syy += y * y; sxy += x * y;
      }
      const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      const d = { lng: Math.cos(theta) / KCOS, lat: Math.sin(theta) / KY };
      const norm = Math.hypot(d.lng, d.lat);
      dir = { lng: d.lng / norm, lat: d.lat / norm };
    }
    const sorted = [...points].sort(
      (a, b) => (a.lng * dir.lng + a.lat * dir.lat) - (b.lng * dir.lng + b.lat * dir.lat),
    );

    // zero-spread praias (e.g. duplicated coordinates): default-length stubs around each point
    const spread = Math.hypot(
      sorted[sorted.length - 1].lng - sorted[0].lng,
      sorted[sorted.length - 1].lat - sorted[0].lat,
    );
    if (sorted.length === 1 || spread < 0.0005) {
      for (const p of sorted) {
        const a = { lat: p.lat - DEFAULT_HALF * dir.lat, lng: p.lng - DEFAULT_HALF * dir.lng };
        const b = { lat: p.lat + DEFAULT_HALF * dir.lat, lng: p.lng + DEFAULT_HALF * dir.lng };
        features.push({
          properties: { praia, pontoId: p.id },
          geometry: { type: 'LineString', coordinates: waterlinePath(a, b, coastline, p) },
        });
      }
      continue;
    }

    // boundaries: geographic midpoints (extrapolated mirror beyond the ends)
    const m: Node[] = [];
    for (let i = 0; i <= sorted.length; i++) {
      m.push(midpoint(sorted[Math.max(i - 1, 0)], sorted[Math.min(i, sorted.length - 1)]));
    }
    m[0] = {
      lat: sorted[0].lat - 0.5 * (sorted[1].lat - sorted[0].lat),
      lng: sorted[0].lng - 0.5 * (sorted[1].lng - sorted[0].lng),
    };
    m[sorted.length] = {
      lat: sorted[sorted.length - 1].lat + 0.5 * (sorted[sorted.length - 1].lat - sorted[sorted.length - 2].lat),
      lng: sorted[sorted.length - 1].lng + 0.5 * (sorted[sorted.length - 1].lng - sorted[sorted.length - 2].lng),
    };

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      const start = toward(m[i], p);
      const end = toward(m[i + 1], p);
      features.push({
        properties: { praia, pontoId: p.id },
        geometry: { type: 'LineString', coordinates: waterlinePath(start, end, coastline, p) },
      });
      // dashed gap on the boundary with the next segment (follows the waterline too)
      if (i < sorted.length - 1) {
        const gi = toward(m[i + 1], p);
        const gj = toward(m[i + 1], sorted[i + 1]);
        features.push({
          properties: { praia, gap: true },
          geometry: { type: 'LineString', coordinates: waterlinePath(gi, gj, coastline, m[i + 1]) },
        });
      }
    }
  }

  const geojson = { type: 'FeatureCollection', features };
  await writeFile(join(ROOT, 'data', 'beaches.geojson'), JSON.stringify(geojson, null, 1) + '\n', 'utf-8');
  console.log(`wrote data/beaches.geojson: ${features.length} features`);
}

main().catch((err) => {
  console.error(`build-segments failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
