import { describe, expect, it } from 'vitest';
import { normalize, joinBulletin } from './matching';
import type { Bulletin, CoordsFile } from './types';

const coords: CoordsFile = {
  beaches: { copacabana: { lat: -22.97, lng: -43.18 } },
  points: [
    { id: 'copacabana--rua-santa-clara', praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara', lat: -22.9713, lng: -43.1851 },
    { id: 'ipanema--rua-joana-angelica', praia: 'Ipanema', referencia: 'Em frente à Rua Joana Angélica', lat: -22.9855, lng: -43.2075 },
  ],
};

function bulletin(pontos: Bulletin['pontos']): Bulletin {
  return { cidade: 'Rio de Janeiro', atualizadoEm: '2026-12-21', fonte: 'INEA via PraiaLimpa.net', pontos };
}

describe('normalize', () => {
  it('strips accents and lowercases', () => {
    expect(normalize('Joana Angélica')).toBe('joana angelica');
    expect(normalize('  Em   frente  ')).toBe('em frente');
  });
});

describe('joinBulletin', () => {
  it('joins exact matches and carries the coords id', () => {
    const r = joinBulletin(bulletin([{ praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara', status: 'propria' }]), coords);
    expect(r.markers).toHaveLength(1);
    expect(r.markers[0].id).toBe('copacabana--rua-santa-clara');
    expect(r.markers[0].matchedBy).toBe('exact');
    expect(r.markers[0].lat).toBeCloseTo(-22.9713);
    expect(r.unmatched).toHaveLength(0);
  });

  it('matches reworded references fuzzily', () => {
    const r = joinBulletin(bulletin([{ praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara,', status: 'impropria' }]), coords);
    expect(r.markers[0].matchedBy).toBe('fuzzy');
    expect(r.markers[0].id).toBe('copacabana--rua-santa-clara');
  });

  it('never fuzzy-matches across different praias', () => {
    const r = joinBulletin(bulletin([{ praia: 'Leblon', referencia: 'Em frente à Rua Santa Clara', status: 'propria' }]), coords);
    expect(r.markers).toHaveLength(0);
    expect(r.unmatched).toHaveLength(1);
  });

  it('consumes each coords point at most once (exact wins over fuzzy)', () => {
    const r = joinBulletin(
      bulletin([
        { praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara', status: 'propria' },  // exact
        { praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara!', status: 'propria' }, // would be fuzzy
      ]),
      coords,
    );
    expect(r.markers.filter((m) => m.id === 'copacabana--rua-santa-clara')).toHaveLength(1);
    expect(r.markers[0].matchedBy).toBe('exact');
    expect(r.unmatched).toHaveLength(1);
    expect(r.unmatched[0].referencia).toBe('Em frente à Rua Santa Clara!');
  });

  it('exact pass runs first: an early fuzzy entry cannot steal a later exact match (I3)', () => {
    // "Rua Santa Clara X" would fuzzy-match santa-clara coords, but the TRUE exact match comes after it
    const r = joinBulletin(
      bulletin([
        { praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara X', status: 'propria' }, // fuzzy candidate
        { praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara', status: 'impropria' }, // exact, comes later
      ]),
      coords,
    );
    const exact = r.markers.find((m) => m.matchedBy === 'exact');
    expect(exact?.referencia).toBe('Em frente à Rua Santa Clara');
    expect(r.markers.find((m) => m.referencia === 'Em frente à Rua Santa Clara X')).toBeUndefined();
    expect(r.unmatched.map((u) => u.referencia)).toContain('Em frente à Rua Santa Clara X');
  });

  it('returns unmatched entries with their original fields', () => {
    const r = joinBulletin(bulletin([{ praia: 'Vidigal', referencia: 'Ponto novo', status: 'impropria' }]), coords);
    expect(r.unmatched).toEqual([{ praia: 'Vidigal', referencia: 'Ponto novo', status: 'impropria' }]);
  });
});
