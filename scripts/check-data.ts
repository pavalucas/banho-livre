import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinBulletin } from '../src/lib/matching';
import type { Bulletin, CoordsFile } from '../src/lib/types';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Spec: unmatched entries are NEVER silently dropped and NEVER break the build —
// the point ships without a marker and the site shows a banner. So this script
// exits 0 with unmatched/fuzzy reports (CI flags them via issues); exit 1 is only
// for structural errors (missing/corrupt files), which genuinely block the build.
async function main(): Promise<void> {
  try {
    const bulletin = JSON.parse(await readFile(join(ROOT, 'data', 'rio-de-janeiro.json'), 'utf-8')) as Bulletin;
    const coords = JSON.parse(await readFile(join(ROOT, 'data', 'coords.json'), 'utf-8')) as CoordsFile;
    const { markers, unmatched } = joinBulletin(bulletin, coords);

    const fuzzy = markers.filter((m) => m.matchedBy === 'fuzzy');
    for (const m of fuzzy) console.log(`FUZZY (confirmar referência em data/coords.json): ${m.praia} | ${m.referencia} → ${m.id}`);
    if (unmatched.length > 0) {
      console.error(`${unmatched.length} ponto(s) sem coordenadas (entrarão sem marcador, com banner no site):`);
      for (const p of unmatched) console.error(`  - ${p.praia} | ${p.referencia} (${p.status})`);
    }

    // CI consumes the count without parsing prose
    if (process.env.GITHUB_ENV) {
      const { appendFile } = await import('node:fs/promises');
      await appendFile(process.env.GITHUB_ENV, `UNMATCHED_COUNT=${unmatched.length}\n`);
      await appendFile(process.env.GITHUB_ENV, `FUZZY_COUNT=${fuzzy.length}\n`);
    }
    console.log(`ok: ${bulletin.pontos.length} pontos | sem coordenadas: ${unmatched.length} | fuzzy: ${fuzzy.length}`);
  } catch (err) {
    console.error(`check-data failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
