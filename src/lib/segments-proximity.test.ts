// C1 regression pin: a segment's geometry must be nearest to its OWN curated point —
// if a segment is closer to a neighbor point of the same praia, statuses paint the wrong stretch.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '../..');
const geojson = JSON.parse(readFileSync(join(ROOT, 'data/beaches.geojson'), 'utf-8')) as {
  features: { properties: { praia?: string; pontoId?: string; gap?: boolean }; geometry: { coordinates: number[][] } }[];
};
const coords = JSON.parse(readFileSync(join(ROOT, 'data/coords.json'), 'utf-8')) as {
  points: { id: string; praia: string; lat: number; lng: number }[];
};

function dist(a: [number, number], b: { lat: number; lng: number }): number {
  return Math.hypot(a[1] - b.lat, a[0] - b.lng);
}

describe('segment geometry belongs to its own point (C1)', () => {
  it("every sampled segment is nearest to its own point among same-praia points", () => {
    const byId = new Map(coords.points.map((p) => [p.id, p]));
    const samePraia = new Map<string, typeof coords.points>();
    for (const p of coords.points) {
      if (!samePraia.has(p.praia)) samePraia.set(p.praia, []);
      samePraia.get(p.praia)!.push(p);
    }
    const wrong: string[] = [];
    for (const f of geojson.features) {
      const { pontoId, praia } = f.properties;
      if (!pontoId) continue;
      const own = byId.get(pontoId)!;
      const ownDist = Math.min(...f.geometry.coordinates.map((c) => dist(c as [number, number], own)));
      const neighbors = (samePraia.get(praia) ?? []).filter((p) => p.id !== pontoId);
      const nearestOther = Math.min(
        Infinity,
        ...neighbors.flatMap((p) => f.geometry.coordinates.map((c) => dist(c as [number, number], p))),
      );
      // C1 signature: another point essentially on the segment while own is far.
      // Legitimate Voronoi boundaries are ~equidistant ties (otherDist ≈ ownDist).
      if (neighbors.length > 0 && ownDist > nearestOther * 2) wrong.push(pontoId);
    }
    expect(wrong).toEqual([]);
  });
});
