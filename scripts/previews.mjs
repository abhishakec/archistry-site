#!/usr/bin/env node
// Draws the 800px PNG previews behind the public addresses previews/<type>.png and how-it-works.png.
//   node scripts/build.mjs --skill <skill>      calls this by itself for every PNG that is older than its diagram
//   node scripts/previews.mjs --skill <skill> [type ...]
// It also draws the pictures of the gallery cards: img/cards/<type>[-dark][@2x].webp, each fits 520 x 320 (or twice that).
// And the pictures the main page and the guide pages show first: img/main/<diagram>[-dark]-<1200|1800>.webp.
// Reads the SVG pictures of the last build (_site/pics), writes img/previews/*.png and source.json (the hash of the
// SVG each PNG was made from). Uses the skill's own headless Chrome / Edge renderer; commit the result.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const i = argv.indexOf('--skill');
const skill = path.resolve(i > -1 ? argv.splice(i, 2)[1] : process.env.ARCHISTRY_SKILL || path.join(here, 'skill'));
const { rasterize, findBrowser } = await import(pathToFileURL(path.join(skill, 'scripts', 'lib', 'raster.mjs')).href);

const pics = path.join(here, '_site', 'pics'), out = path.join(here, 'img', 'previews'), stamp = path.join(out, 'source.json');
fs.mkdirSync(out, { recursive: true });
const names = argv.length ? argv : fs.readdirSync(pics).filter((f) => /^[a-z0-9-]+\.svg$/.test(f) && !/-(dark|transparent)\.svg$/.test(f)).map((f) => f.slice(0, -4));
const source = fs.existsSync(stamp) ? JSON.parse(fs.readFileSync(stamp, 'utf8')) : {};
if (names.some((n) => fs.readFileSync(path.join(pics, n + '.svg'), 'utf8').includes('data-archistry-fonts="small"'))) {
  console.error('The pictures in _site already carry the small fonts of the site, so their hashes would be wrong. Run scripts/build.mjs: it draws every preview that is out of date.'); process.exit(1);
}
// only what is older than its drawing, or missing, is drawn again; delete a picture to have it drawn anew
const read = (n) => fs.readFileSync(path.join(pics, n + '.svg'), 'utf8');
const hash = (...all) => { const h = crypto.createHash('sha256'); for (const n of all) h.update(read(n)); return h.digest('hex').slice(0, 16); };
const old = names.filter((n) => source[n] !== hash(n) || !fs.existsSync(path.join(out, n + '.png')));
let bytes = 0;
for (let k = 0; k < old.length; k += 10) {
  const part = old.slice(k, k + 10).map((name) => {
    const svg = fs.readFileSync(path.join(pics, name + '.svg'), 'utf8');
    const m = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/);
    return { name, svg, width: +m[1], height: +m[2], scale: (name === 'how-it-works' ? 1400 : 800) / +m[1], format: 'png' };
  });
  rasterize(part).forEach((png, n) => {
    fs.writeFileSync(path.join(out, part[n].name + '.png'), png); bytes += png.length;
    source[part[n].name] = crypto.createHash('sha256').update(part[n].svg).digest('hex').slice(0, 16);
  });
}
fs.writeFileSync(stamp, JSON.stringify(Object.fromEntries(Object.entries(source).sort()), null, 1) + '\n');
/* the skill's renderer writes PNG and JPG only; a canvas in the same browser writes WebP */
function webp(jobs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-')), page = path.join(tmp, 'p.html');
  fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>const jobs=${JSON.stringify(jobs).replace(/</g, '\\u003c')};(async()=>{for(const j of jobs){const im=new Image();im.src=URL.createObjectURL(new Blob([j.svg],{type:'image/svg+xml'}));await im.decode();const c=document.createElement('canvas');c.width=j.w;c.height=j.h;c.getContext('2d').drawImage(im,0,0,j.w,j.h);const p=document.createElement('pre');p.textContent=c.toDataURL('image/webp',.86);document.body.append(p)}document.body.append(Object.assign(document.createElement('i'),{id:'done'}))})()</script>`);
  try {
    const r = spawnSync(findBrowser(), ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${path.join(tmp, 'u')}`, '--virtual-time-budget=60000', '--dump-dom', pathToFileURL(page).href], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120000 });
    const got = [...(r.stdout || '').matchAll(/<pre>data:image\/webp;base64,([^<]+)<\/pre>/g)].map((m) => Buffer.from(m[1], 'base64'));
    if (got.length !== jobs.length) throw new Error(`the browser drew ${got.length} of ${jobs.length} WebP pictures`);
    return got;
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* best effort */ } }
}
const cards = path.join(here, 'img', 'cards'), cstamp = path.join(cards, 'source.json'); fs.mkdirSync(cards, { recursive: true });
const csource = fs.existsSync(cstamp) ? JSON.parse(fs.readFileSync(cstamp, 'utf8')) : {}, types = names.filter((n) => n !== 'how-it-works' && (csource[n] !== hash(n, n + '-dark') || ['', '@2x', '-dark', '-dark@2x'].some((x) => !fs.existsSync(path.join(cards, n + x + '.webp')))));
let cbytes = 0;
for (let k = 0; k < types.length; k += 5) {
  const jobs = [];
  for (const n of types.slice(k, k + 5)) {
    const h = crypto.createHash('sha256');
    for (const t of ['', '-dark']) {
      const svg = fs.readFileSync(path.join(pics, n + t + '.svg'), 'utf8'), m = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/), fit = Math.min(520 / m[1], 320 / m[2]);
      h.update(svg); for (const x of [1, 2]) jobs.push({ svg, w: Math.round(m[1] * fit * x), h: Math.round(m[2] * fit * x), file: n + t + (x > 1 ? '@2x' : '') + '.webp' });
    }
    csource[n] = h.digest('hex').slice(0, 16);
  }
  webp(jobs).forEach((b, i) => { fs.writeFileSync(path.join(cards, jobs[i].file), b); cbytes += b.length; });
}
fs.writeFileSync(cstamp, JSON.stringify(Object.fromEntries(Object.entries(csource).sort()), null, 1) + '\n');
const first = path.join(here, 'img', 'main'), fstamp = path.join(first, 'source.json'); fs.mkdirSync(first, { recursive: true });
const fsource = fs.existsSync(fstamp) ? JSON.parse(fs.readFileSync(fstamp, 'utf8')) : {}, shown = names.filter((n) => fsource[n] !== hash(n, n + '-dark') || ['', '-dark'].some((t) => [1200, 1800].some((w) => !fs.existsSync(path.join(first, `${n}${t}-${w}.webp`)))));
let fbytes = 0;
for (let k = 0; k < shown.length; k += 4) {
  const jobs = [];
  for (const n of shown.slice(k, k + 4)) for (const t of ['', '-dark']) {
    const svg = read(n + t), m = svg.match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/);
    for (const w of [1200, 1800]) jobs.push({ svg, w, h: Math.round((w * m[2]) / m[1]), file: `${n}${t}-${w}.webp` });
  }
  webp(jobs).forEach((b, i) => { fs.writeFileSync(path.join(first, jobs[i].file), b); fbytes += b.length; });
  for (const n of shown.slice(k, k + 4)) fsource[n] = hash(n, n + '-dark');
}
fs.writeFileSync(fstamp, JSON.stringify(Object.fromEntries(Object.entries(fsource).sort()), null, 1) + '\n');
console.log(`wrote ${shown.length * 4} first pictures to img/main/  (${(fbytes / 1024).toFixed(0)} KB)`);
console.log(`wrote ${types.length * 4} card pictures to img/cards/  (${(cbytes / 1024).toFixed(0)} KB)`);
console.log(`wrote ${old.length} previews to img/previews/  (${(bytes / 1024).toFixed(0)} KB)`);
