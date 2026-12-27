import { describe, expect, it } from 'vitest';
import { bannerText } from './banner';
import type { ScrapedPoint } from './types';

const unmatched: ScrapedPoint[] = [
  { praia: 'Vidigal', referencia: 'Ponto novo A', status: 'propria' },
  { praia: 'Joatinga', referencia: 'Ponto novo B', status: 'impropria' },
];

describe('bannerText', () => {
  it('returns empty string when nothing is unmatched', () => {
    expect(bannerText([], { bannerUnmatched: '{n} ponto(s) aguardando' })).toBe('');
  });

  it('includes the count and both praia names', () => {
    const text = bannerText(unmatched, { bannerUnmatched: '{n} ponto(s) aguardando localização' });
    expect(text).toContain('2');
    expect(text).toContain('Vidigal');
    expect(text).toContain('Joatinga');
  });
});
