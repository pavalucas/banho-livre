// GeoJSON↔coords sync is build-time: geometry drifting from curated points must fail the suite.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { segmentStyle, type SegmentProps } from './segments';
import type { CoordsFile } from './types';

const ROOT = join(__dirname, '../..');
const geojson = JSON.parse(readFileSync(join(ROOT, 'data/beaches.geojson'), 'utf-8')) as {
  features: { properties: SegmentProps; geometry: { coordinates: number[][] } }[];
};
const coords = JSON.parse(readFileSync(join(ROOT, 'data/coords.json'), 'utf-8')) as CoordsFile;

describe('beaches.geojson ↔ coords.json sync', () => {
  it('every sampled segment matches exactly one curated point and vice versa', () => {
    const segmentIds = geojson.features.filter((f) => f.properties.pontoId).map((f) => f.properties.pontoId!);
    const coordIds = coords.points.map((p) => p.id);
    expect(new Set(segmentIds).size).toBe(segmentIds.length); // no duplicates
    expect(segmentIds.sort()).toEqual(coordIds.sort());
  });

  it('every feature carries a praia that exists in coords', () => {
    const praiaNames = new Set(coords.points.map((p) => p.praia));
    for (const f of geojson.features) {
      expect(praiaNames.has(f.properties.praia)).toBe(true);
    }
  });

  it('every segment has enough geometry to draw', () => {
    for (const f of geojson.features) {
      expect(f.geometry.coordinates.length).toBeGreaterThanOrEqual(2);
      for (const [lng, lat] of f.geometry.coordinates) {
        expect(lng).toBeLessThan(-43); // Rio de Janeiro state of mind
        expect(lat).toBeLessThan(-22.8);
        expect(lat).toBeGreaterThan(-23.2);
      }
    }
  });
});

describe('segmentStyle', () => {
  it('colors by the owning point status', () => {
    const statusOf = (id: string) => (id === 'a' ? 'propria' : id === 'b' ? 'impropria' : undefined);
    expect(segmentStyle({ praia: 'X', pontoId: 'a' }, statusOf)).toEqual({ color: '#16a34a' });
    expect(segmentStyle({ praia: 'X', pontoId: 'b' }, statusOf)).toEqual({ color: '#dc2626' });
  });

  it('renders unknown pontoId gray (never paints where INEA made no claim)', () => {
    expect(segmentStyle({ praia: 'X', pontoId: 'zzz' }, () => undefined)).toEqual({ color: '#9ca3af' });
  });

  it('renders gaps gray and dashed', () => {
    expect(segmentStyle({ praia: 'X', gap: true }, () => undefined)).toEqual({
      color: '#9ca3af',
      dasharray: [2, 3],
    });
  });
});
