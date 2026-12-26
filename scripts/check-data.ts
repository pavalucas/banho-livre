import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinBulletin } from '../src/lib/matching';
import type { Bulletin, CoordsFile } from '../src/lib/types';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function main(): Promise<void> {
  try {
    const bulletin = JSON.parse(await readFile(join(ROOT, 'data', 'rio-de-janeiro.json'), 'utf-8')) as Bulletin;
    const coords = JSON.parse(await readFile(join(ROOT, 'data', 'coords.json'), 'utf-8')) as CoordsFile;
    const { unmatched } = joinBulletin(bulletin, coords);
    if (unmatched.length > 0) {
      console.error(`check-data failed: ${unmatched.length} ponto(s) sem coordenadas:`);
      for (const p of unmatched) console.error(`  - ${p.praia} | ${p.referencia} (${p.status})`);
      process.exit(1);
    }
    console.log(`ok: todos os ${bulletin.pontos.length} pontos têm coordenadas`);
  } catch (err) {
    console.error(`check-data failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
