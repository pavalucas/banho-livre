import { describe, expect, it } from 'vitest';
import { distKm, project } from './geo';

// Rio's latitude — the scale constants must treat 1° lat ≈ 110 km, 1° lng ≈ 102 km.
const RIO = { lat: -23, lng: -43.18 };

describe('distKm', () => {
  it('treats a degree of latitude as ~110 km, not 1 km', () => {
    const a = { lat: RIO.lat, lng: RIO.lng };
    const b = { lat: RIO.lat + 0.01, lng: RIO.lng };
    expect(distKm(a, b)).toBeGreaterThan(1); // 1.1 km — a degree is NOT a km
    expect(distKm(a, b)).toBeLessThan(1.3);
  });

  it('treats a degree of longitude as ~102 km at Rio', () => {
    const a = { lat: RIO.lat, lng: RIO.lng };
    const b = { lat: RIO.lat, lng: RIO.lng + 0.01 };
    expect(distKm(a, b)).toBeGreaterThan(0.95);
    expect(distKm(a, b)).toBeLessThan(1.1);
  });
});

describe('project', () => {
  const a = { lat: RIO.lat, lng: RIO.lng };
  const b = { lat: RIO.lat + 0.01, lng: RIO.lng }; // 1.1 km N-S chord

  it('a point far off the chord end reports the true distance, not a collapsed one', () => {
    // 5 km north of a: the old mixed-units version collapsed the projection
    // onto the chord start and reported ~0.05 km.
    const far = { lat: RIO.lat + 0.045, lng: RIO.lng };
    const { distKm: d, t } = project(far, a, b);
    expect(t).toBe(1); // clamped: beyond the segment end
    expect(d).toBeGreaterThan(3.5); // ~3.8 km from the clamped endpoint
  });

  it('a point on the chord reports ~0', () => {
    const on = { lat: RIO.lat + 0.005, lng: RIO.lng };
    expect(project(on, a, b).distKm).toBeLessThan(0.001);
  });
});
