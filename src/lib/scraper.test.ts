// Fixture saved from the live page on 2026-12-26 (bulletin 21/12/2026):
// 39 points — 18 própria, 20 imprópria, 1 amostragem-nao-realizada.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBulletin } from './scraper';

const fixtureHtml = readFileSync(
  join(__dirname, '../../tests/fixtures/rio-de-janeiro.html'),
  'utf-8',
);

describe('parseBulletin', () => {
  it('parses every .beach entry', () => {
    const b = parseBulletin(fixtureHtml);
    expect(b.pontos).toHaveLength(39);
    expect(b.pontos.filter((p) => p.status === 'propria')).toHaveLength(18);
    expect(b.pontos.filter((p) => p.status === 'impropria')).toHaveLength(20);
    expect(b.pontos.filter((p) => p.status === 'amostragem-nao-realizada')).toHaveLength(1);
    expect(b.cidade).toBe('Rio de Janeiro');
    expect(b.fonte).toBe('INEA via PraiaLimpa.net');
    expect(b.atualizadoEm).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(b.pontos[0]).toEqual({
      praia: expect.any(String),
      referencia: expect.any(String),
      status: expect.any(String),
    });
  });

  it('decodes HTML entities in reference text', () => {
    const b = parseBulletin(fixtureHtml);
    // fixture contains "Em frente à Rua Garcia D&#39;Ávila" (Ipanema)
    const ipanema = b.pontos.find((p) => p.referencia.includes("D'Ávila"));
    expect(ipanema?.praia).toBe('Ipanema');
  });

  it('throws on unknown status', () => {
    expect(() => parseBulletin(fixtureHtml.replace('status propria', 'status boa'))).toThrow(
      /unknown status/i,
    );
  });

  it('throws when there are no beach entries', () => {
    expect(() => parseBulletin('<html></html>')).toThrow(/no beach entries|atualizado/i);
  });
});
