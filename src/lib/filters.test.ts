import { describe, expect, it } from 'vitest';
import { filterMarkers } from './filters';
import type { Marker } from './types';

const markers: Marker[] = [
  { id: 'a', praia: 'Copacabana', referencia: 'Em frente à Rua Santa Clara', status: 'propria', lat: 0, lng: 0, matchedBy: 'exact' },
  { id: 'b', praia: 'Ipanema', referencia: 'Em frente à Rua Joana Angélica', status: 'impropria', lat: 0, lng: 0, matchedBy: 'exact' },
  { id: 'c', praia: 'Ipanema', referencia: 'Centro da praia', status: 'amostragem-nao-realizada', lat: 0, lng: 0, matchedBy: 'exact' },
];

describe('filterMarkers', () => {
  it('returns all with todos or no filter', () => {
    expect(filterMarkers(markers, { status: 'todos' })).toHaveLength(3);
    expect(filterMarkers(markers, {})).toHaveLength(3);
  });

  it('filters by each status', () => {
    expect(filterMarkers(markers, { status: 'propria' }).map((m) => m.id)).toEqual(['a']);
    expect(filterMarkers(markers, { status: 'impropria' }).map((m) => m.id)).toEqual(['b']);
    expect(filterMarkers(markers, { status: 'amostragem-nao-realizada' }).map((m) => m.id)).toEqual(['c']);
  });

  it('query matches praia', () => {
    expect(filterMarkers(markers, { query: 'copa' }).map((m) => m.id)).toEqual(['a']);
  });

  it('query strips accents (Angélica finds Joana Angélica)', () => {
    expect(filterMarkers(markers, { query: 'Angélica' }).map((m) => m.id)).toEqual(['b']);
  });

  it('status and query AND together', () => {
    expect(filterMarkers(markers, { status: 'impropria', query: 'ipanema' }).map((m) => m.id)).toEqual(['b']);
    expect(filterMarkers(markers, { status: 'propria', query: 'ipanema' })).toHaveLength(0);
  });
});
