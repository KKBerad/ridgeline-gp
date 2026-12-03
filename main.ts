// Ridgeline GP — hand-in program (Node 22, standard library only).
//
// The game itself is the static site in game/: plain files a desktop
// browser opens offline, no build step and no network request. This
// program hands it in the make.fun way: it copies game/ and screenshots/
// from beside this file into the output directory and writes
// dossier.json there with buildDossier from the vendored kit library
// (vendor/makefun-game.ts, the kit's copy, unchanged — the gate rebuilds
// the dossier with the same library and compares byte for byte).
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Revised: the hand-in logs the dossier size on success so a local run
// shows at a glance that the entry was written, and a refusal exits 1.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps, mirrored so a local run fails loudly here instead of
// silently at grading: at most 4 screenshots of 256 KiB each, at most
// 993 entries and 48 MiB under game/, no path under game/ over 1000
// bytes, and the dossier's source text capped at 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: handed in game/ and screenshots/ with a ${dossier.length}-byte dossier.json`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: the dossier builder refused this entry: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
