import type { Marker } from './types';

export type Translations = Record<string, string>;

/**
 * Reference text for a marker: original pt always; English only when the
 * curated translation exists. Unknown ids are ignored (pt fallback).
 */
export function refText(m: Marker, lang: 'pt' | 'en', translations: Translations): string {
  if (lang === 'pt') return m.referencia;
  return translations[m.id] ?? m.referencia;
}
