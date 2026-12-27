import { describe, expect, it } from 'vitest';
import { popupHtml } from './popup';
import type { Marker } from './types';

const m: Marker = {
  id: 'copacabana--rua-santa-clara',
  praia: 'Copacabana',
  referencia: 'Em frente à Rua Santa Clara',
  status: 'propria',
  lat: -22.9732295,
  lng: -43.1855419,
  matchedBy: 'exact',
};

describe('popupHtml', () => {
  it('renders pt popup with status label and dd/mm/aaaa date', () => {
    const html = popupHtml(m, 'pt', '2026-12-21');
    expect(html).toContain('Copacabana');
    expect(html).toContain('Em frente à Rua Santa Clara');
    expect(html).toContain('Própria');
    expect(html).toContain('21/12/2026');
  });

  it('renders en popup with en status label', () => {
    const html = popupHtml(m, 'en', '2026-12-21');
    expect(html).toContain('Copacabana');
    expect(html).toContain('Safe to swim');
    expect(html).toContain('21/12/2026');
  });

  it('labels the n-a status', () => {
    const html = popupHtml({ ...m, status: 'amostragem-nao-realizada' }, 'pt', '2026-12-21');
    expect(html).toContain('Sem amostragem');
  });
});
