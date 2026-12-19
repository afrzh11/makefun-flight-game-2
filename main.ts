// Senja di Atas Kawah — titik masuk penyerahan make.fun.
// Permainan statisnya hidup di game/ dan tangkapan layarnya di screenshots/;
// berkas ini hanya membungkus keduanya jadi dossier.json lewat pustaka kit.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? join(here, 'out');

const dossier = buildDossier(here, {
  text_max_bytes: 4 * 1024 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
});

mkdirSync(outDir, { recursive: true });
const target = join(outDir, 'dossier.json');
writeFileSync(target, dossier);
console.log(`Senja di Atas Kawah dossier: ${dossier.byteLength} bytes -> ${target}`);
