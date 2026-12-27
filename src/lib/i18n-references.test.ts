import { describe, expect, it } from 'vitest';
import { refText } from './i18n-references';
import type { Marker } from './types';

const m: Marker = {
  id: 'copacabana--rua-santa-clara',
  praia: 'Copacabana',
  referencia: 'Em frente à Rua Santa Clara',
  status: 'propria',
  lat: 0,
  lng: 0,
  matchedBy: 'exact',
};

const translations = { 'copacabana--rua-santa-clara': 'In front of Rua Santa Clara', 'unknown--id': 'ignored' };

describe('refText', () => {
  it('pt always returns the original', () => {
    expect(refText(m, 'pt', translations)).toBe('Em frente à Rua Santa Clara');
  });

  it('en with a key returns the translation', () => {
    expect(refText(m, 'en', translations)).toBe('In front of Rua Santa Clara');
  });

  it('en without a key falls back to the original without throwing', () => {
    expect(refText({ ...m, id: 'sem--traducao' }, 'en', translations)).toBe('Em frente à Rua Santa Clara');
    expect(refText(m, 'en', {})).toBe('Em frente à Rua Santa Clara');
  });
});
