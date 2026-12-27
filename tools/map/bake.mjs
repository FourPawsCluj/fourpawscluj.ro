// Draws the painted grounds once into src/static/img/paint/ and writes src/map-base.sha256, which
// tools/build.py checks. The page shows these images, not the SVG: watercolor filters are slow to repaint on phones.
//   map-<w>          the map of Cluj (AVIF + WebP) from src/map-base.svg (widths: MAP_WIDTHS in tools/build.py)
//   edge-<colour>    the wet upper edge of a field of paint; it ends in the field's flat colour
//   pool             the uneven pigment laid over a field, one seamless tile
//
//     node tools/map/bake.mjs
//
// Needs Google Chrome, playwright-core (see below), cwebp and avifenc (Homebrew `webp`, `libavif`).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), OUT = join(ROOT, 'src', 'static', 'img', 'paint');
const py = args => execFileSync('python3', ['-I', '-B', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
const [widths, vb] = JSON.parse(py(['-c', 'import sys, json; sys.path.insert(0, sys.argv[1]); import build; print(json.dumps([build.MAP_WIDTHS, build.VIEWBOX]))', join(ROOT, 'tools')]));
const svg = py([join(ROOT, 'tools', 'build.py'), '--map-base']);

// playwright-core is not installed here: PLAYWRIGHT_DIR names any project on this computer that has it
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR || join(process.env.HOME, 'Documents/dev/products/resortbuggy'), 'package.json'))('playwright-core');

const EDGES = { orange: ['#FFAE4A', '#FF9421'], lime: ['#CBF595', '#A9E363'], blue: ['#93D6F3', '#62BCE6'] };  // [field, rim]: the fields are --home, --out, --sky in page.html
const edge = (flat, rim) => `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="180" viewBox="0 0 1000 90"><filter id="f" filterUnits="userSpaceOnUse" x="-60" y="-60" width="1120" height="260" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".011 .02" numOctaves="3" seed="31" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="52" xChannelSelector="R" yChannelSelector="G" result="s"/><feGaussianBlur in="s" stdDeviation="6" result="b"/>
<feFlood flood-color="${rim}"/><feComposite in2="s" operator="in" result="k"/><feComposite in="k" in2="b" operator="arithmetic" k1="-1.15" k2="1" result="r"/><feComposite in="r" in2="s" operator="in" result="rim"/><feMerge><feMergeNode in="s"/><feMergeNode in="rim"/></feMerge></filter>
<rect x="-200" y="36" width="1400" height="400" fill="${flat}" filter="url(#f)"/></svg>`;
const pool = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480"><filter id="p" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".00625" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .1 0 0 0 0 .2 0 0 0 0 0 .42 0 0 0 -.16"/></filter><rect width="480" height="480" filter="url(#p)"/></svg>`;

const jobs = [...widths.map(w => [`map-${w}`, w, Math.round(w * vb[3] / vb[2]), svg, 56, 74]),
  ...Object.entries(EDGES).map(([n, c]) => [`edge-${n}`, 2000, 180, edge(...c), 0, 80]), ['pool', 120, 120, pool, 0, 50]];
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'bake-')), browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [name, width, height, body, qa, qw] of jobs) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${body}`);
    const png = join(tmp, name + '.png');
    await page.screenshot({ path: png, omitBackground: true });
    execFileSync('cwebp', ['-quiet', '-q', String(qw), '-alpha_q', name === 'pool' ? '40' : '90', '-m', '6', png, '-o', join(OUT, name + '.webp')]);
    if (qa) execFileSync('avifenc', ['-q', String(qa), '-s', '4', '-j', '4', png, join(OUT, name + '.avif')], { stdio: 'ignore' });
    await page.close();
  }
} finally { await browser.close(); rmSync(tmp, { recursive: true }); }
writeFileSync(join(ROOT, 'src', 'map-base.sha256'), createHash('sha256').update(svg).digest('hex') + '\n');
console.log(jobs.map(j => j[0]).join(' '));
