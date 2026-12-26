import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBulletin } from '../src/lib/scraper';

const URL_SOURCE = 'https://praialimpa.net/rio-de-janeiro/rio-de-janeiro/';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rio-de-janeiro.json');
const USER_AGENT = 'banholivre/0.1 (+https://github.com/pavalucas/banho-livre)';

async function main(): Promise<void> {
  try {
    const res = await fetch(URL_SOURCE, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${URL_SOURCE}`);
    const bulletin = parseBulletin(await res.text());
    await mkdir(dirname(OUT), { recursive: true });
    await writeFile(OUT, JSON.stringify(bulletin, null, 2) + '\n', 'utf-8');
    console.log(`ok: ${bulletin.pontos.length} pontos, boletim ${bulletin.atualizadoEm}`);
  } catch (err) {
    console.error(`update-data failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
