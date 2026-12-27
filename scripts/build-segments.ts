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

/** PCA direction of the shoreline nodes, in degree space (per praia, fallback east-west) */
async function fetchShoreDirections(): Promise<Record<string, { lng: number; lat: number }>> {
  const names = Object.values(BEACH_ALIASES).flat().join('|');
  const q = `[out:json][timeout:90];nwr["natural"="beach"]["name"~"${names}"]${BBOX};out geom;`;
  const json = await overpass(q) as {
    elements: { tags?: Record<string, string>; geometry?: Coord[]; members?: { geometry?: Coord[] }[] }[];
  };
  const dirs: Record<string, { lng: number; lat: number }> = {};
  for (const el of json.elements) {
    const name = el.tags?.name ?? '';
    const praiaKey = Object.entries(BEACH_ALIASES).find(([, aliases]) =>
      aliases.some((a) => name.toLowerCase().includes(a.toLowerCase())),
    )?.[0];
    if (!praiaKey || dirs[praiaKey]) continue;
    const coords: Coord[] = [
      ...(el.geometry ?? []),
      ...(el.members ?? []).flatMap((m) => m.geometry ?? []),
    ].filter((c) => c.lat !== undefined && c.lon !== undefined);
    if (coords.length < 8) continue;

    // local metric projection, then PCA
    const meanLat = coords.reduce((s, c) => s + c.lat, 0) / coords.length;
    const kx = 111_320 * Math.cos((meanLat * Math.PI) / 180);
    const ky = 110_540;
    let sxx = 0, syy = 0, sxy = 0;
    for (const c of coords) {
      const x = (c.lon - (coords.reduce((s, c2) => s + c2.lon, 0) / coords.length)) * kx;
      const y = (c.lat - meanLat) * ky;
      sxx += x * x; syy += y * y; sxy += x * y;
    }
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const dx = Math.cos(theta) / kx;
    const dy = Math.sin(theta) / ky;
    const norm = Math.hypot(dx, dy);
    dirs[praiaKey] = { lng: dx / norm, lat: dy / norm };
    console.log(`dir: ${name} → ${praiaKey} (${coords.length} nodes)`);
  }
  return dirs;
}

function midpoint(a: { lat: number; lng: number }, b: { lat: number; lng: number }): { lat: number; lng: number } {
  return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
}

/** segment endpoint: 20% of the way from boundary b toward the point (shrink toward own point) */
function toward(b: { lat: number; lng: number }, p: { lat: number; lng: number }) {
  return { lat: b.lat + 0.2 * (p.lat - b.lat), lng: b.lng + 0.2 * (p.lng - b.lng) };
}

const SHRINK = 0.2;
const DEFAULT_HALF = 0.003; // ~330m for single-point / zero-spread praias

async function main(): Promise<void> {
  const coords = JSON.parse(await readFile(join(ROOT, 'data', 'coords.json'), 'utf-8')) as CoordsFile;
  const dirs = await fetchShoreDirections();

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
    const dir = dirs[praia] ?? { lng: 1, lat: 0 };
    // sort alongshore by projection onto the beach direction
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
        features.push({
          properties: { praia, pontoId: p.id },
          geometry: {
            type: 'LineString',
            coordinates: [
              [p.lng - DEFAULT_HALF * dir.lng, p.lat - DEFAULT_HALF * dir.lat],
              [p.lng, p.lat],
              [p.lng + DEFAULT_HALF * dir.lng, p.lat + DEFAULT_HALF * dir.lat],
            ],
          },
        });
      }
      continue;
    }

    // boundaries: geographic midpoints (extrapolated mirror beyond the ends)
    const m: { lat: number; lng: number }[] = [];
    for (let i = 0; i <= sorted.length; i++) {
      const prev = sorted[Math.max(i - 1, 0)];
      const next = sorted[Math.min(i, sorted.length - 1)];
      m.push(midpoint(prev, next)); // i=0 and i=n extrapolate via clamped neighbors
    }
    // NOTE: m[0] uses (p0,p0) → equals p0; mirror instead for the true extrapolation:
    m[0] = { lat: sorted[0].lat - 0.5 * (sorted[1].lat - sorted[0].lat), lng: sorted[0].lng - 0.5 * (sorted[1].lng - sorted[0].lng) };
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
        geometry: { type: 'LineString', coordinates: [[start.lng, start.lat], [p.lng, p.lat], [end.lng, end.lat]] },
      });
      // dashed gap on the boundary with the next segment (centered on the midpoint)
      if (i < sorted.length - 1) {
        const gi = toward(m[i + 1], p);
        const gj = toward(m[i + 1], sorted[i + 1]);
        features.push({
          properties: { praia, gap: true },
          geometry: { type: 'LineString', coordinates: [[gi.lng, gi.lat], [gj.lng, gj.lat]] },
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
