// I1 regression pin: text scraped from praialimpa.net (auto-committed by CI, no human gate)
// must never inject HTML into popups or the sidebar.
import { describe, expect, it } from 'vitest';
import { escapeHtml } from './escape';
import { popupHtml } from './popup';
import type { Marker } from './types';

const evil: Marker = {
  id: 'x--x',
  praia: 'Praia <img src=x onerror=alert(1)>',
  referencia: 'Em frente à <script>alert(1)</script>Rua',
  status: 'propria',
  lat: 0,
  lng: 0,
  matchedBy: 'exact',
};

describe('escapeHtml', () => {
  it('neutralizes HTML metacharacters', () => {
    expect(escapeHtml('<script>"x"&\'')).toBe('&lt;script&gt;&quot;x&quot;&amp;&#39;');
  });
});

describe('popupHtml escaping', () => {
  it('escapes scraped text (no raw <script> in output)', () => {
    const html = popupHtml(evil, 'pt', '2026-12-21');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
  });
});
