import type { Bulletin, ScrapedPoint, Status } from './types';

const VALID_STATUSES: Status[] = ['propria', 'impropria', 'amostragem-nao-realizada'];

/** Decode the handful of HTML entities praialimpa emits. */
function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function text(s: string): string {
  return decodeEntities(s).replace(/\s+/g, ' ').trim();
}

/** dd/mm/aaaa → aaaa-mm-dd */
function isoDate(ddmmaaaa: string): string {
  const m = ddmmaaaa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) throw new Error(`unparseable date: ${ddmmaaaa}`);
  const [, d, mo, y] = m;
  return `${y}-${mo}-${d}`;
}

/**
 * Parse a praialimpa.net city page into a Bulletin.
 * Throws on: missing "Atualizado em", unknown status class, zero .beach entries.
 */
export function parseBulletin(html: string): Bulletin {
  const dateMatch = html.match(/Atualizado em (\d{2}\/\d{2}\/\d{4})/);
  if (!dateMatch) throw new Error('no "Atualizado em" date found in page');

  const beachRe =
    /<div class="beach"><div class="status ([a-z-]+)">[^<]*<\/div><div class="name"><a href="[^"]*">([^<]*)<\/a><\/div><div class="location">([\s\S]*?)<\/div><\/div>/g;

  const pontos: ScrapedPoint[] = [];
  for (const m of html.matchAll(beachRe)) {
    const statusClass = m[1];
    if (!VALID_STATUSES.includes(statusClass as Status)) {
      throw new Error(`unknown status "${statusClass}"`);
    }
    pontos.push({
      praia: text(m[2]),
      referencia: text(m[3]),
      status: statusClass as Status,
    });
  }

  if (pontos.length === 0) throw new Error('no beach entries found in page');

  return {
    cidade: 'Rio de Janeiro',
    atualizadoEm: isoDate(dateMatch[1]),
    fonte: 'INEA via PraiaLimpa.net',
    pontos,
  };
}
