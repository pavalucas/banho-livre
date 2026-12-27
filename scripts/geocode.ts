import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Bulletin, CoordsPoint } from '../src/lib/types';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BBOX = '(-23.10,-43.60,-22.89,-43.10)';

const OVERPASS_ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function overpass(query: string): Promise<unknown> {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[(attempt - 1) % OVERPASS_ENDPOINTS.length];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'User-Agent': 'banholivre/0.1 (+https://github.com/pavalucas/banho-livre)' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) return res.json();
      if (res.status === 429 || res.status >= 500) {
        console.log(`  (HTTP ${res.status}, backing off ${15 * attempt}s)`);
        await sleep(15_000 * attempt);
        continue;
      }
      throw new Error(`Overpass HTTP ${res.status}`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Overpass HTTP 4')) throw err;
      console.log(`  (${err instanceof Error ? err.message : err}, backing off ${15 * attempt}s)`);
      await sleep(15_000 * attempt);
    }
  }
  throw new Error('Overpass failed after retries');
}

/** OSM beach names → praia key as it appears in the bulletin */
const BEACH_ALIASES: Record<string, string[]> = {
  Copacabana: ['Copacabana'],
  Leme: ['Leme'],
  Arpoador: ['Arpoador'],
  Ipanema: ['Ipanema'],
  Leblon: ['Leblon'],
  Diabo: ['Diabo'],
  Vidigal: ['Vidigal'],
  'São Conrado': ['São Conrado', 'Sao Conrado', 'Gávea'],
  Joatinga: ['Joatinga'],
  'Barra da Tijuca': ['Barra da Tijuca', 'Barra'],
  Pepino: ['Pepino', 'Pepê', 'Pepe'],
  Recreio: ['Recreio'],
  'Pontal de Sernambetiba': ['Pontal', 'Sernambetiba', 'Macumba'],
  Grumari: ['Grumari', 'Grumari'],
  Prainha: ['Prainha'],
  'Barra de Guaratiba': ['Guaratiba'],
  Urca: ['Urca'],
  Vermelha: ['Vermelha'],
  Flamengo: ['Flamengo'],
  Glória: ['Glória', 'Gloria'],
  Botafogo: ['Botafogo'],
};

/** the shoreline avenue per beach, for diagnostics when a street name isn't found */
const AVENUES: Record<string, string> = {
  Copacabana: 'Avenida Atlântica',
  Leme: 'Avenida Atlântica',
  Ipanema: 'Avenida Vieira Souto',
  Leblon: 'Avenida Delfim Moreira',
};

interface Spec {  /** place at the OSM node of this street nearest to the beach shoreline */
  street?: string[];
  /** refine: nearest node of this way to seed */
  refineWay?: string;
  refineSeed?: [number, number];
  /** fully manual estimate (no OSM query) */
  manual?: [number, number];
}

const SPECS: Record<string, Spec> = {
  'Arpoador|Canto esquerdo da praia': {},
  'Barra da Tijuca|Em frente à Avenida Ayrton Senna': { manual: [-23.0010, -43.2900] },
  'Barra da Tijuca|Em frente ao Riviera Country Club': { manual: [-23.0030, -43.3030] },
  'Barra da Tijuca|Em frente ao 2º GMAR (Bombeiros)': { manual: [-23.0050, -43.3120] },
  'Barra da Tijuca|Quebra-Mar - Em frente à Rua Sargento João de Faria': { manual: [-23.0065, -43.3180] },
  'Barra de Guaratiba|Em frente à Escola Ana Neri': { manual: [-23.0565, -43.5480] },
  'Botafogo|Em frente à Rua Marquês de Olinda': { street: ['Marquês de Olinda'] },
  'Botafogo|Em frente à comporta de Botafogo': {},
  'Copacabana|Em frente à Rua Francisco Otaviano': { street: ['Francisco Otaviano'] },
  'Copacabana|Em frente à Rua Souza Lima': { street: ['Souza Lima'] },
  'Copacabana|Em frente à Rua Santa Clara': { street: ['Santa Clara'] },
  'Copacabana|Em frente à Rua República do Peru': { street: ['República do Peru'] },
  'Diabo|Centro da praia': {},
  'Flamengo|Foz do rio Carioca': { manual: [-22.9352, -43.1698] },
  'Flamengo|Em frente à Rua Corrêa Dutra': { street: ['Corrêa Dutra'] },
  'Glória|Ao lado da Marina da Glória': { manual: [-22.9253, -43.1706] },
  'Grumari|Canto direito da praia': {},
  'Grumari|Centro da praia': {},
  'Ipanema|Em frente à Rua Paul Redefern': { street: ['Redefern', 'Redefen'] },
  "Ipanema|Em frente à Rua Garcia D'Ávila": { street: ["Garcia D'Ávila"] },
  'Ipanema|Em frente à Rua Joana Angélica': { street: ['Joana Angélica'] },
  'Joatinga|Centro da praia': {},
  'Leblon|Em frente à Rua Rita Ludolf': { street: ['Rita Ludolf'] },
  'Leblon|Em frente à Rua Bartolomeu Mitre': { street: ['Bartolomeu Mitre'] },
  'Leblon|Em frente à Rua Afrânio de Melo Franco': { street: ['Afrânio de Melo Franco'] },
  'Leme|Em frente à Rua Aurelino Leal': { street: ['Aurelino Leal'] },
  'Pepino|Em frente à Avenida Princesa Diana de Galles': { refineWay: 'Avenida Princesa Diana de Galles', refineSeed: [-23.0060, -43.3400] },
  'Pontal de Sernambetiba|Em frente ao canal de Sernambetiba': {},
  'Pontal de Sernambetiba|Em frente ao nº 6.287 da Estrada do Pontal': {},
  'Prainha|Centro da praia': {},
  'Recreio|Em frente à Rua Manuel Jorge Lydia': { street: ['Manuel Jorge Lydia'] },
  'Recreio|Canto direito da Reserva Biológica de Marapendi': {},
  'Recreio|Canto esquerdo da Reserva Biológica de Marapendi': {},
  'Recreio|Em frente ao salão de eventos': {},
  'São Conrado|Em frente ao nº 220 da Avenida Prefeito Mendes de Morais': { refineWay: 'Avenida Prefeito Mendes de Morais', refineSeed: [-23.0085, -43.2620] },
  'São Conrado|Canto esquerdo da praia, próximo ao costão rochoso': { manual: [-23.0080, -43.2560] },
  'Urca|Centro da praia': {},
  'Vermelha|Centro da praia': {},
  'Vidigal|Centro da praia': {},
};

function slug(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-');
}

function pointId(praia: string, referencia: string): string {
  return `${slug(praia)}--${slug(referencia).slice(0, 60)}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Coord { lat: number; lon: number }

/** fetch all beach polygons once, bucketed by praia key via aliases */
async function fetchBeaches(): Promise<Record<string, { centroid: Coord; shore: Coord[] }>> {
  const names = Object.values(BEACH_ALIASES).flat().join('|');
  const q = `[out:json][timeout:90];nwr["natural"="beach"]["name"~"${names}"]${BBOX};out geom;`;
  const json = (await overpass(q)) as {
    elements: { tags?: Record<string, string>; geometry?: Coord[]; members?: { geometry?: Coord[] }[] }[];
  };
  const beaches: Record<string, { centroid: Coord; shore: Coord[] }> = {};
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
    if (coords.length === 0) continue;
    const centroid = {
      lat: coords.reduce((s, c) => s + c.lat, 0) / coords.length,
      lon: coords.reduce((s, c) => s + c.lon, 0) / coords.length,
    };
    beaches[praiaKey] = { centroid, shore: coords };
    console.log(`beach: ${name} → ${praiaKey} (centroid ${centroid.lat.toFixed(5)}, ${centroid.lon.toFixed(5)}, ${coords.length} nodes)`);
  }
  return beaches;
}

function nearest<T extends Coord>(target: Coord, list: T[]): T {
  return list.slice().sort(
    (a, b) => Math.hypot(a.lat - target.lat, a.lon - target.lon) - Math.hypot(b.lat - target.lat, b.lon - target.lon),
  )[0];
}

async function geocode(spec: Spec, praia: string, beaches: Record<string, { centroid: Coord; shore: Coord[] }>) {
  const beach = beaches[praia];
  if (spec.manual) return { lat: spec.manual[0], lng: spec.manual[1], source: 'manual' };

  // street: the street's mouth — its node closest to the beach shoreline
  if (spec.street && beach) {
    for (const pattern of spec.street) {
      const q = `[out:json][timeout:60];way["highway"]["name"~"${pattern}",i]${BBOX}->.s;node(w.s);out body;`;
      const json = (await overpass(q)) as { elements: Coord[] };
      const nodes = json.elements;
      if (nodes.length === 0) continue;
      let mouth = nodes[0];
      let mouthDist = Infinity;
      for (const n of nodes) {
        let bestD = Infinity;
        for (const s of beach.shore) {
          const d = Math.hypot(s.lat - n.lat, s.lon - n.lon);
          if (d < bestD) bestD = d;
        }
        if (bestD < mouthDist) {
          mouthDist = bestD;
          mouth = n;
        }
      }
      const shore = nearest(mouth, beach.shore);
      return { lat: shore.lat, lng: shore.lon, source: `osm:boca da rua (${pattern}, ${nodes.length} nodes, ${mouthDist.toFixed(3)}° da praia)` };
    }
    // spelling trouble: log what actually touches the beach avenue so variants can be fixed
    const avenue = AVENUES[praia];
    if (avenue) {
      const q = `[out:json][timeout:60];way["highway"]["name"="${avenue}"]${BBOX}->.a;way(bn.a);out tags;`;
      const json = (await overpass(q)) as { elements: { tags?: Record<string, string> }[] };
      const names = [...new Set(json.elements.map((e) => e.tags?.name).filter((n): n is string => !!n && !n.includes(avenue)))];
      console.log(`  (ruas que tocam ${avenue}: ${names.slice(0, 25).join(' · ')})`);
    }
    return { lat: beach.centroid.lat, lng: beach.centroid.lon, source: 'osm:beach-centroid (street not found — needs review)' };
  }
  if (spec.refineWay && spec.refineSeed) {
    const q = `[out:json][timeout:60];way["highway"]["name"="${spec.refineWay}"]${BBOX}->.w;node(w.w);out body;`;
    const json = (await overpass(q)) as { elements: Coord[] };
    const nodes = json.elements;
    if (nodes.length === 0) return null;
    const best = nearest({ lat: spec.refineSeed[0], lon: spec.refineSeed[1] }, nodes);
    return { lat: best.lat, lng: best.lon, source: 'osm:way-node' };
  }
  // descriptive point: beach centroid
  if (beach) {
    return { lat: beach.centroid.lat, lng: beach.centroid.lon, source: 'osm:beach-centroid' };
  }
  return null;
}

async function main(): Promise<void> {
  const bulletin = JSON.parse(await readFile(join(ROOT, 'data', 'rio-de-janeiro.json'), 'utf-8')) as Bulletin;
  const beaches = await fetchBeaches();
  const rows: { id: string; praia: string; referencia: string; lat: number; lng: number; source: string }[] = [];

  for (const p of bulletin.pontos) {
    const spec = SPECS[`${p.praia}|${p.referencia}`];
    const id = pointId(p.praia, p.referencia);
    let hit: { lat: number; lng: number; source: string } | null = null;
    try {
      hit = spec ? await geocode(spec, p.praia, beaches) : null;
    } catch (err) {
      console.log(`  (query error, will mark missing: ${err instanceof Error ? err.message : err})`);
    }
    if (hit) {
      rows.push({ id, praia: p.praia, referencia: p.referencia, lat: hit.lat, lng: hit.lng, source: hit.source });
      console.log(`✓ ${p.praia} | ${p.referencia} → ${hit.lat.toFixed(5)}, ${hit.lng.toFixed(5)} [${hit.source}]`);
    } else {
      rows.push({ id, praia: p.praia, referencia: p.referencia, lat: NaN, lng: NaN, source: 'MISSING — needs manual' });
      console.log(`✗ ${p.praia} | ${p.referencia} → MISSING`);
    }
    await sleep(2500); // Overpass etiquette
  }

  const missing = rows.filter((r) => Number.isNaN(r.lat));
  console.log(`\n${rows.length - missing.length}/${rows.length} geocoded, ${missing.length} missing`);

  const points: CoordsPoint[] = rows
    .filter((r) => !Number.isNaN(r.lat))
    .map(({ id, praia, referencia, lat, lng }) => ({ id, praia, referencia, lat, lng }));

  await writeFile(
    join(ROOT, 'data', 'coords-review.json'),
    JSON.stringify({ generatedFrom: bulletin.atualizadoEm, rows, points }, null, 2) + '\n',
    'utf-8',
  );
  console.log('review file: data/coords-review.json');
}

main().catch((err) => {
  console.error(`geocode failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
