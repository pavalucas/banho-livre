import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CoordsFile } from '../src/lib/types';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BBOX = '(-23.10,-43.60,-22.89,-43.10)';

/** OSM beach names → praia key as it appears in the bulletin (exact-ish aliases only) */
const BEACH_ALIASES: Record<string, string[]> = {
  Copacabana: ['Copacabana'],
  Leme: ['Leme'],
  Arpoador: ['Arpoador'],
  Ipanema: ['Ipanema'],
  Leblon: ['Leblon'],
  Diabo: ['Diabo'],
  Vidigal: ['Vidigal'],
  'São Conrado': ['Conrado'],
  Joatinga: ['Joatinga'],
  'Barra da Tijuca': ['Barra da Tijuca'],
  Pepino: ['Pepino', 'Pepê'],
  Recreio: ['Recreio'],
  'Pontal de Sernambetiba': ['Pontal', 'Sernambetiba', 'Macumba'],
  Grumari: ['Grumari'],
  Prainha: ['Prainha'],
  'Barra de Guaratiba': ['Guaratiba'],
  Urca: ['Urca'],
  Vermelha: ['Vermelha'],
  Flamengo: ['Flamengo'],
  Glória: ['Glória'],
  Botafogo: ['Botafogo'],
};

interface Coord { lat: number; lon: number }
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

async function fetchBeaches(): Promise<Record<string, Coord[]>> {
  const names = Object.values(BEACH_ALIASES).flat().join('|');
  const q = `[out:json][timeout:90];nwr["natural"="beach"]["name"~"${names}"]${BBOX};out geom;`;
  const json = await overpass(q) as {
    elements: { tags?: Record<string, string>; geometry?: Coord[]; members?: { geometry?: Coord[] }[] }[];
  };
  const beaches: Record<string, Coord[]> = {};
  for (const el of json.elements) {
    const name = el.tags?.name ?? '';
    const praiaKey = Object.entries(BEACH_ALIASES).find(([, aliases]) =>
      aliases.some((a) => name.toLowerCase().includes(a.toLowerCase())),
    )?.[0];
    if (!praiaKey || beaches[praiaKey]) continue;
    const coords: Coord[] = [
      ...(el.geometry ?? []),
      ...(el.members ?? []).flatMap((m) => m.geometry ?? []),
    ].filter((c) => c.lat !== undefined && c.lon !== undefined);
    if (coords.length >= 2) beaches[praiaKey] = coords;
    console.log(`beach: ${name} → ${praiaKey} (${coords.length} nodes)`);
  }
  return beaches;
}

function nearestShoreIndex(node: Coord, shore: Coord[]): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < shore.length; i++) {
    const d = Math.hypot(shore[i].lat - node.lat, shore[i].lon - node.lon);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function toLngLat(nodes: Coord[]): number[][] {
  return nodes.map((n) => [n.lon, n.lat]);
}

/** drop boundary jumps: keep the longest run of consecutive nodes closer than ~800m */
function trimJumps(nodes: Coord[]): Coord[] {
  const MAX_EDGE = 0.008; // degrees
  let bestStart = 0;
  let bestLen = 0;
  let start = 0;
  for (let i = 1; i <= nodes.length; i++) {
    const jump = i === nodes.length
      || Math.hypot(nodes[i].lat - nodes[i - 1].lat, nodes[i].lon - nodes[i - 1].lon) > MAX_EDGE;
    if (jump) {
      const len = i - start;
      if (len > bestLen) { bestLen = len; bestStart = start; }
      start = i;
    }
  }
  return nodes.slice(bestStart, bestStart + bestLen);
}

/** keep vertices sparse: at most ~12 per segment */
function downsample(nodes: Coord[], max = 12): Coord[] {
  if (nodes.length <= max) return nodes;
  const step = Math.max(1, Math.floor(nodes.length / max));
  const out: Coord[] = [];
  for (let i = 0; i < nodes.length; i += step) out.push(nodes[i]);
  if (out[out.length - 1] !== nodes[nodes.length - 1]) out.push(nodes[nodes.length - 1]);
  return out;
}

async function main(): Promise<void> {
  const coords = JSON.parse(await readFile(join(ROOT, 'data', 'coords.json'), 'utf-8')) as CoordsFile;
  const beaches = await fetchBeaches();

  // group curated points per praia
  const byPraia = new Map<string, CoordsFile['points']>();
  for (const p of coords.points) {
    if (!byPraia.has(p.praia)) byPraia.set(p.praia, []);
    byPraia.get(p.praia)!.push(p);
  }

  const features: {
    properties: Record<string, unknown>;
    geometry: { type: 'LineString'; coordinates: number[][] };
  }[] = [];
  const synthetic: string[] = [];

  for (const [praia, points] of byPraia) {
    const shore = beaches[praia];
    // degenerate polygon or far projections → straight sub-segments per point
    let projections: { p: CoordsFile['points'][number]; idx: number; dist: number }[] | null = null;
    if (shore) {
      projections = points.map((p) => {
        let idx = 0;
        let dist = Infinity;
        for (let i = 0; i < shore.length; i++) {
          const d = Math.hypot(shore[i].lat - p.lat, shore[i].lon - p.lng);
          if (d < dist) { dist = d; idx = i; }
        }
        return { p, idx, dist };
      });
      const bounds: number[] = [0];
      for (let i = 0; i < projections.length - 1; i++) {
        const raw = Math.floor((projections[i].idx + projections[i + 1].idx) / 2);
        bounds.push(Math.max(bounds[bounds.length - 1] + 1, raw)); // strictly monotonic
      }
      bounds.push(Math.max(shore.length - 1, bounds[bounds.length - 1] + 1));
      projections.sort((a, b) => a.idx - b.idx); // intervals follow alongshore order
      const tooFar = projections.some((pr) => pr.dist > 0.03);
      if (tooFar) projections = null; // polygon unusable for this praia
    }

    if (!shore || !projections) {
      // no usable OSM polygon: straight sub-segments oriented along the point spread
      synthetic.push(praia);
      const sorted = [...points].sort((a, b) => a.lng - b.lng);
      sorted.forEach((p, i) => {
        const next = sorted[i + 1] ?? sorted[i - 1];
        const dir = next
          ? { lng: Math.sign(next.lng - p.lng) || 1, lat: Math.sign(next.lat - p.lat) || 0.35 }
          : { lng: 1, lat: 0.35 };
        const half = next ? Math.max(Math.abs(next.lng - p.lng) / 2, 0.002) : 0.003;
        features.push({
          properties: { praia, pontoId: p.id },
          geometry: {
            type: 'LineString',
            coordinates: [
              [p.lng - dir.lng * half, p.lat - dir.lat * half * 0.35],
              [p.lng, p.lat],
              [p.lng + dir.lng * half, p.lat + dir.lat * half * 0.35],
            ],
          },
        });
      });
      continue;
    }

    // owned intervals between midpoints of consecutive projections, anchored at
    // the projections themselves; un-sampled beach ends become gap features
    // (never paint quality INEA didn't claim). Single-point praias own the beach.
    projections.sort((a, b) => a.idx - b.idx); // intervals follow alongshore order

    if (projections.length === 1) {
      const nodes = downsample(trimJumps(shore.slice(0, shore.length)));
      features.push({
        properties: { praia, pontoId: projections[0].p.id },
        geometry: { type: 'LineString', coordinates: toLngLat(nodes) },
      });
      continue;
    }

    const bounds: number[] = projections.map((pr) => pr.idx);
    for (let i = 0; i < projections.length - 1; i++) {
      bounds[i] = Math.floor((projections[i].idx + projections[i + 1].idx) / 2);
    }

    for (let i = 0; i < projections.length; i++) {
      const from = bounds[i];
      const to = i + 1 < projections.length ? bounds[i + 1] : bounds[i];
      let nodes = downsample(trimJumps(shore.slice(from, to + 1)));
      if (nodes.length < 2) {
        const a = shore[Math.min(from, shore.length - 1)];
        const b = shore[Math.max(from - 1, 0)];
        nodes = downsample([b, a]);
      }
      features.push({
        properties: { praia, pontoId: projections[i].p.id },
        geometry: { type: 'LineString', coordinates: toLngLat(nodes) },
      });
    }

    const firstIdx = projections[0].idx;
    const lastIdx = projections[projections.length - 1].idx;
    if (firstIdx > 1) {
      features.push({
        properties: { praia, gap: true },
        geometry: { type: 'LineString', coordinates: toLngLat(downsample(trimJumps(shore.slice(0, firstIdx + 1)))) },
      });
    }
    if (lastIdx < shore.length - 2) {
      features.push({
        properties: { praia, gap: true },
        geometry: { type: 'LineString', coordinates: toLngLat(downsample(trimJumps(shore.slice(lastIdx, shore.length)))) },
      });
    }
  }

  const geojson = { type: 'FeatureCollection', features };
  await writeFile(join(ROOT, 'data', 'beaches.geojson'), JSON.stringify(geojson, null, 1) + '\n', 'utf-8');
  console.log(`wrote data/beaches.geojson: ${features.length} features` + (synthetic.length ? ` (synthetic for: ${synthetic.join(', ')})` : ''));
}

main().catch((err) => {
  console.error(`build-segments failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
