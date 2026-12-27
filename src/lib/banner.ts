import type { ScrapedPoint } from './types';

/**
 * Banner text for bulletin entries without coordinates.
 * '' when everything matched (no banner rendered).
 */
export function bannerText(unmatched: ScrapedPoint[], ui: Record<string, string>): string {
  if (unmatched.length === 0) return '';
  const names = unmatched.map((p) => p.praia).join(', ');
  return `${ui.bannerUnmatched.replace('{n}', String(unmatched.length))}: ${names}`;
}

export const ISSUES_URL = 'https://github.com/pavalucas/banho-livre/issues';
