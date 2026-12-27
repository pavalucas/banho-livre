const KCOS = 111.32 * Math.cos((-23 * Math.PI) / 180); // km per degree of longitude at Rio
const KY = 110.54; // km per degree of latitude

export interface Node {
  lat: number;
  lng: number;
}

/** distance in km, with both axes scaled correctly (1° lat ≈ 110 km, 1° lng ≈ 102 km) */
export function distKm(a: Node, b: Node): number {
  return Math.hypot((a.lng - b.lng) * KCOS, (a.lat - b.lat) * KY);
}

/**
 * Perpendicular distance from p to the SEGMENT a→b (km), plus the along-segment
 * fraction t (clamped to [0,1]). Both axes in km — mixing them makes far points
 * report tiny distances and pollutes corridor filters.
 */
export function project(p: Node, a: Node, b: Node): { distKm: number; t: number } {
  const dx = (b.lng - a.lng) * KCOS;
  const dy = (b.lat - a.lat) * KY;
  const L2 = dx * dx + dy * dy || 1e-9;
  let t = ((p.lng - a.lng) * KCOS * dx + (p.lat - a.lat) * KY * dy) / L2;
  t = Math.max(0, Math.min(1, t));
  const px: Node = { lng: a.lng + (t * dx) / KCOS, lat: a.lat + (t * dy) / KY };
  return { distKm: distKm(p, px), t };
}
