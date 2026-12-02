// Ember Coast Grand Prix — the entry program (Node 22, standard library only).
// It hands the game in: copies this directory's game/ and screenshots/ to the
// output directory and writes /output/dossier.json with the vendored make.fun
// library, which is the summary the judge reads.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: only text_max_bytes shapes the dossier's bytes; the
// others refuse an entry the scorer would refuse, so a local run reports them
// here instead of the entry failing on the server.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// Copy the game and its screenshots into the output directory first, so the
// dossier is built from exactly what the grader will see.
mkdirSync(out, { recursive: true });
if (!existsSync(join(here, 'game', 'index.html'))) fail('game/index.html is missing');
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(`main.ts: ${listProblems(out, caps).join('\nmain.ts: ') || 'see the error above'}`);
  process.exitCode = 1;
}

// ---- what is wrong, in plain lines ---------------------------------------
// A compact re-check of the caps buildDossier enforces, so a refused local run
// names every problem at once instead of only the first one buildDossier met.

function listProblems(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  // game/: plain files and directories only, within the file, byte and path caps.
  const gameDir = join(dir, 'game');
  let entries = 0;
  let bytes = 0;
  let indexBytes: number | null = null;
  const walk = (path: string, rel: string): void => {
    for (const e of readdirSync(path, { withFileTypes: true })) {
      const childRel = rel === '' ? e.name : `${rel}/${e.name}`;
      entries += 1;
      if (Buffer.byteLength(childRel) > GAME_PATH_MAX_BYTES) {
        found.push(`game/${childRel} is a path of ${n(Buffer.byteLength(childRel))} bytes (max ${n(GAME_PATH_MAX_BYTES)})`);
      }
      const child = join(path, e.name);
      if (e.isDirectory()) walk(child, childRel);
      else if (e.isFile()) {
        const size = lstatSync(child).size;
        bytes += size;
        if (childRel === 'index.html') indexBytes = size;
      } else {
        found.push(`game/${childRel} is not a plain file or directory`);
      }
    }
  };
  try {
    walk(gameDir, '');
  } catch {
    found.push('game/ cannot be read');
  }
  if (entries > caps.game_max_files) found.push(`game/ has ${n(entries)} files and directories (max ${n(caps.game_max_files)})`);
  if (bytes > caps.game_max_bytes) found.push(`game/ is ${n(bytes)} bytes (max ${n(caps.game_max_bytes)})`);
  if (indexBytes === null) found.push('game/index.html is missing');
  else if (indexBytes > INDEX_HTML_MAX_BYTES) found.push(`game/index.html is ${n(indexBytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);

  // screenshots/: 1 to 4 PNG or JPEG files, each within its size cap.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  let shots: string[] = [];
  try {
    shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    found.push('screenshots/ cannot be read');
  }
  if (shots.length === 0) found.push('screenshots/ holds no image');
  if (shots.length > maxShots) found.push(`screenshots/ has ${n(shots.length)} files (max ${n(maxShots)})`);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`screenshots/${name}: bad name (letters, digits and . _ -, not starting with . or -)`);
    const path = join(shotsDir, name);
    const size = lstatSync(path).size;
    if (size > maxShotBytes) found.push(`screenshots/${name} is ${n(size)} bytes (max ${n(maxShotBytes)})`);
    const head = new Uint8Array(8);
    const fd = readHead(path, head);
    if (fd !== null) {
      const magic = Buffer.from(head);
      if (!magic.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }
  return found;
}

// Read the first 8 bytes of a file (enough to tell a PNG from a JPEG).
function readHead(path: string, head: Uint8Array): Uint8Array | null {
  try {
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    return head;
  } catch {
    return null;
  }
}
