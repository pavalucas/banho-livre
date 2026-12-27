import type { Bulletin, CoordsFile, JoinResult, Marker } from './types';
import type { CoordsPoint } from './types';

/** lowercase, strip diacritics (NFD), collapse whitespace */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** standard Levenshtein edit distance */
function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]) as number[][];
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

function similarity(a: string, b: string): number {
  if (a.length === 0 && b.length === 0) return 1;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

const FUZZY_THRESHOLD = 0.85;

/**
 * Join a bulletin to curated coordinates.
 * Match rule: same normalized praia AND equal normalized referencia → 'exact';
 * else same normalized praia AND referencia similarity ≥ 0.85 → 'fuzzy';
 * else the entry is unmatched. Each coords point is consumed at most once,
 * exact pass first so a later fuzzy entry can't steal it.
 */
export function joinBulletin(bulletin: Bulletin, coords: CoordsFile): JoinResult {
  const byPraia = new Map<string, { index: number; used: boolean }[]>();
  coords.points.forEach((p, index) => {
    const key = normalize(p.praia);
    if (!byPraia.has(key)) byPraia.set(key, []);
    byPraia.get(key)!.push({ index, used: false });
  });

  const markers: Marker[] = [];
  const unmatched: Bulletin['pontos'] = [];
  const fuzzyCandidates: { ponto: Bulletin['pontos'][number]; byPraia: Map<string, { index: number; used: boolean }[]> }[] = [];

  // pass 1: exact matches for every entry (an early fuzzy entry can't steal a later exact match)
  const pending: { ponto: Bulletin['pontos'][number]; refKey: string; praiaKey: string }[] = [];
  for (const ponto of bulletin.pontos) {
    const praiaKey = normalize(ponto.praia);
    const refKey = normalize(ponto.referencia);
    const candidates = byPraia.get(praiaKey) ?? [];
    const hit = candidates.find((c) => !c.used && normalize(coords.points[c.index].referencia) === refKey);
    if (hit) {
      hit.used = true;
      pushMarker(markers, coords.points[hit.index], ponto, 'exact');
    } else {
      pending.push({ ponto, refKey, praiaKey });
    }
  }

  // pass 2: fuzzy for the leftovers
  for (const { ponto, refKey, praiaKey } of pending) {
    const candidates = byPraia.get(praiaKey) ?? [];
    const best = candidates
      .filter((c) => !c.used)
      .map((c) => ({ c, sim: similarity(normalize(coords.points[c.index].referencia), refKey) }))
      .sort((x, y) => y.sim - x.sim)[0];
    if (best && best.sim >= FUZZY_THRESHOLD) {
      best.c.used = true;
      pushMarker(markers, coords.points[best.c.index], ponto, 'fuzzy');
    } else {
      unmatched.push(ponto);
    }
  }

  return { markers, unmatched };
}

function pushMarker(
  markers: Marker[],
  cp: CoordsPoint,
  ponto: Bulletin['pontos'][number],
  matchedBy: Marker['matchedBy'],
): void {
  markers.push({
    id: cp.id,
    praia: ponto.praia,
    referencia: ponto.referencia,
    status: ponto.status,
    lat: cp.lat,
    lng: cp.lng,
    matchedBy,
  });
}
