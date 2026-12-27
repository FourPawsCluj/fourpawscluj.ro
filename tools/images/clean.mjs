// Takes the studio background's light out of the cut-outs' edges, and rounds the top of Emilia's hair where the original photo is cropped flat.
//     node tools/images/clean.mjs <dir with <name>.png from cut.swift>     → src/cutouts/<name>.webp, then: bash tools/images/cutouts.sh
// Needs playwright-core (a project that has it: PLAYWRIGHT_DIR), its Chromium, and cwebp.
import { createRequire } from 'node:module'; import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), dir = process.argv[2], require = createRequire(join(process.env.PLAYWRIGHT_DIR || join(process.env.HOME, 'Documents/dev/products/resortbuggy'), 'package.json')); const { chromium } = require('playwright-core');
const c = process.env.HOME + '/Library/Caches/ms-playwright', d = readdirSync(c).filter(x => /^chromium-\d+$/.test(x)).sort().pop();
const b = await chromium.launch({ executablePath: `${c}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing` }), p = await b.newPage();
for (const n of ['dog', 'cat', 'bird', 'rabbit', 'hamster', 'dragon', 'emilia'].filter(n => existsSync(join(dir, n + '.png')))) {
  const url = await p.evaluate(async ([src, em]) => { const i = new Image(); i.src = src; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const g = k.getContext('2d'); g.drawImage(i, 0, 0); const o = g.getImageData(0, 0, k.width, k.height), q = o.data, bg = em ? [232, 222, 198] : [222, 220, 217];
    for (let j = 0; j < q.length; j += 4) { let a = q[j + 3] / 255; if (a > 0 && a < 1) { for (let t = 0; t < 3; t++) q[j + t] = Math.max(0, Math.min(255, (q[j + t] - (1 - a) * bg[t]) / a)); a = Math.max(0, (a - .22) / .78); q[j + 3] = a * 255; }
      if (em) { const x = (j / 4) % k.width, y = Math.floor(j / 4 / k.width), top = 1 + ((x - 317) / 74) ** 2 * 15; if (y < 26 && Math.abs(x - 317) < 100) q[j + 3] *= Math.max(0, Math.min(1, (y - top) / 2)); } }
    g.putImageData(o, 0, 0); return k.toDataURL('image/png'); }, ['data:image/png;base64,' + readFileSync(join(dir, n + '.png')).toString('base64'), n === 'emilia']);
  const f = join(dir, n + '-clean.png'); writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); execFileSync('cwebp', ['-quiet', '-q', '86', '-alpha_q', '95', f, '-o', join(here, 'src', 'cutouts', n + '.webp')]); }
await b.close(); console.log('clean');
