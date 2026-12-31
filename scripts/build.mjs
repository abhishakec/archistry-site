#!/usr/bin/env node
// Builds the Archistry website into ./_site (GitHub Pages or any static host).
//
//   node scripts/build.mjs --skill <path to the archistry skill repo>
//   node scripts/build.mjs --skill ../.claude/skills/archistry --serve        # preview at http://127.0.0.1:4173/
//   node scripts/build.mjs --skill skill --serve 8080
//
// The website lives in its own repository, so installing the skill never downloads it.
// Every diagram is drawn here, by the skill's own engine, from the skill's example specs: the interactive page,
// the .drawio file and the pictures (SVG, light and dark) come from the same spec in the same run, so a picture
// and its live page cannot disagree. Every diagram has the header card.
// Anything missing or failed stops the build. No browser and no dependencies needed. Node 18+.
// --skill defaults to $ARCHISTRY_SKILL, then ./skill (a checkout), then ../.claude/skills/archistry.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { slimmer } from './slim-svg.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(here, '_site');
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; };
const die = (msg) => { console.error('\nBUILD FAILED  ' + msg); process.exit(1); };

const candidates = [arg('--skill'), process.env.ARCHISTRY_SKILL, path.join(here, 'skill'), path.join(here, '..', '.claude', 'skills', 'archistry')].filter(Boolean);
const skill = candidates.map((p) => path.resolve(p)).find((p) => fs.existsSync(path.join(p, 'scripts', 'lib', 'types.mjs')));
if (!skill) die('cannot find the Archistry skill repo. Pass --skill <path> (a clone of https://github.com/abhishakec/archistry).');
const cli = path.join(skill, 'scripts', 'archistry.mjs');
const { TYPES, STAGES, ASKS } = await import(pathToFileURL(path.join(skill, 'scripts', 'lib', 'types.mjs')).href);
const types = Array.isArray(TYPES) ? TYPES : Object.values(TYPES);
const engines = new Set(types.map((t) => t.engine)).size;
const version = JSON.parse(fs.readFileSync(path.join(skill, 'package.json'), 'utf8')).version;

const PAGES = ['index.html', 'gallery.html', 'changelog.html', '404.html'];
// What each project stage is for: the line under its heading in the gallery.
const ABOUT = {
  Discover: 'Agree on the goals, the people and the processes before you design.',
  Architect: 'Decide how systems, data, access and sign-in fit together.',
  Design: 'Settle the screens, record statuses, routing and classes.',
  Agentforce: 'Plan what an AI agent does, what it can use and where it stops.',
  Build: 'Show what each flow does and how changes reach production.',
  Test: 'Show what is tested, who tests it and what is still open.',
  Release: 'Plan the work, the go-live weekend and the risks.',
};
// The type drawn in the hero.
const HERO = 'solution-architecture';
// Names of earlier releases: their pages redirect, so old links keep working.
const RETIRED = {
  'business-process': 'business-process-detail',
  'lightning-page-wireframe': 'salesforce-wireframe',
  flowchart: 'flow-logic',
  'automation-map': 'flow-logic',
};

const SITE = 'https://archistry.dev/', REPO = 'https://github.com/abhishakec/archistry';
// IndexNow (Bing, Yandex and others): the public key file that proves the pings of the deploy workflow come from this site.
const INDEXNOW = '52c99a9936be8b34df38c3a01a6ab1c0';

const copyDir = (from, to, filter = () => true) => {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b, filter);
    else if (filter(e.name)) fs.copyFileSync(a, b);
  }
};
const run = (args) => new Promise((ok, bad) => {
  execFile(process.execPath, [cli, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (e, stdout, stderr) => (e ? bad(new Error(`archistry ${args[0]} ${path.basename(args[1])}: ${(stdout + stderr).trim() || e.message}`)) : ok(stdout)));
});
const need = (file) => { if (!fs.existsSync(file) || fs.statSync(file).size < 500) throw new Error('missing or empty: ' + path.relative(out, file)); return file; };
const svgSize = (file) => {
  const m = fs.readFileSync(file, 'utf8').slice(0, 400).match(/<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/);
  if (!m) throw new Error('no size in ' + file);
  return { w: Math.round(+m[1]), h: Math.round(+m[2]) };
};
const headerMode = (drawio) => {
  const cell = fs.readFileSync(drawio, 'utf8').match(/style="[^"]*sfdHeader=top[^"]*"/);
  return cell ? (cell[0].match(/sfdMode=(\w+)/) || [])[1] || 'card' : 'none';
};
const pool = async (jobs, n) => { const q = jobs.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await q.shift()(); })); };

/* 1. the pages and their assets */
fs.rmSync(out, { recursive: true, force: true });
const dir = (d) => { const p = path.join(out, d); fs.mkdirSync(p, { recursive: true }); return p; };
dir('.');
copyDir(path.join(here, 'assets'), dir('assets'));
copyDir(path.join(skill, 'docs', 'brand'), dir('brand'), (n) => /\.(svg|woff)$/.test(n));
for (const f of ['CNAME', 'favicon.ico', 'robots.txt', INDEXNOW + '.txt']) fs.copyFileSync(path.join(here, f), path.join(out, f));
fs.copyFileSync(path.join(here, 'assets', 'share.png'), path.join(out, 'cover.png')); // the address earlier releases used
if (arg('--releases')) fs.copyFileSync(arg('--releases'), path.join(out, 'releases.json')); // a saved copy, to build without GitHub
else execFileSync(process.execPath, [path.join(here, 'scripts', 'fetch-releases.mjs'), path.join(out, 'releases.json')], { stdio: 'inherit' });
// the changelog page holds the releases as HTML; without an answer from GitHub it shows the skill's own version and a link
await import(pathToFileURL(path.join(here, 'assets', 'releases.js')).href);
const releases = JSON.parse(fs.readFileSync(path.join(out, 'releases.json'), 'utf8')), RELEASES = globalThis.RELEASES;
const latest = releases.length ? releases : [{ tag: version, name: `Archistry ${version}`, html: '' }];

/* 2. the diagrams: spec with the wanted header -> html + drawio + pictures */
const ex = dir('examples'), pics = dir('pics'), hero = dir('hero');
async function draw({ spec, base, pic, header = 'card', opts = [], dark = true, touch }) {
  spec.header = header;
  fs.writeFileSync(base + '.json', JSON.stringify(spec, null, 2) + '\n');
  await run(['build', base + '.json', '-o', base, '--format', 'drawio,html', ...opts]);
  if (touch) { fs.writeFileSync(base + '.drawio', touch(fs.readFileSync(base + '.drawio', 'utf8'))); await run(['convert', base + '.drawio', '-o', base + '.html']); }
  need(base + '.html'); need(base + '.drawio');
  const mode = headerMode(base + '.drawio');
  if (mode !== header) throw new Error(`${path.basename(base)} has the "${mode}" header, expected "${header}"`);
  await run(['export', base + '.drawio', '--page', '1', '-o', pic + '.svg']);
  if (dark) await run(['export', base + '.drawio', '--page', '1', '--theme', 'dark', '-o', pic + '-dark.svg']);
  need(pic + '.svg'); if (dark) need(pic + '-dark.svg');
}
/* how-it-works only: the round trip between the two files gets an arrowhead at both ends */
function howTouch(xml) {
  const edge = /<mxCell id="e_drawio_html"[^>]*>/;
  if (!edge.test(xml)) die('how-it-works: no "e_drawio_html" in the diagram');
  return xml.replace(edge, (c) => c.replace('endArrow=block;', 'endArrow=block;startArrow=block;startFill=1;startSize=5;'));
}
const icons = Number((execFileSync(process.execPath, [path.join(skill, 'scripts', 'archistry.mjs'), 'icons', 'list'], { encoding: 'utf8' }).match(/(\d+) icons/) || [])[1]) || die('the skill does not say how many icons it has');
const readSpec = (name) => {
  const f = path.join(skill, 'examples', name + '.json');
  if (!fs.existsSync(f)) throw new Error(`no example spec for "${name}" in the skill repo`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
};
const failed = [];
const guard = (name, fn) => async () => { try { await fn(); } catch (e) { failed.push(`${name}: ${e.message}`); } };
const t0 = Date.now();
await pool([
  ...types.map((t) => guard(t.name, () => draw({ spec: readSpec(t.name), base: path.join(ex, t.name), pic: path.join(pics, t.name) }))),
  guard('hero', async () => {
    const base = path.join(hero, HERO);
    await draw({ spec: readSpec(HERO), base, pic: base, opts: ['--animate'] });
    // the poster moves like the live page does with Animate on; it rests under reduced motion
    const css = '<style>.sfd-flow{stroke-dasharray:7 6;animation:f 1.1s linear infinite}@keyframes f{to{stroke-dashoffset:-26}}@media (prefers-reduced-motion:reduce){.sfd-flow{animation:none;stroke-dasharray:none}}</style></svg>';
    for (const f of [base, base + '-dark']) {
      const svg = fs.readFileSync(f + '.svg', 'utf8');
      if (!/sfd-flow/.test(svg)) throw new Error('the hero picture has no connectors to animate');
      fs.writeFileSync(f + '-flow.svg', svg.replace(/<\/svg>\s*$/, () => css));
    }
  }),
  guard('how-it-works', () => draw({
    spec: JSON.parse(fs.readFileSync(path.join(here, 'specs', 'how-it-works.json'), 'utf8').replaceAll('{{TYPES}}', types.length).replaceAll('{{ENGINES}}', engines).replaceAll('{{ICONS}}', icons)),
    base: path.join(out, 'how-it-works'), pic: path.join(pics, 'how-it-works'), touch: howTouch,
  })),
], Math.min(4, os.cpus().length));
if (failed.length) die(`${failed.length} diagram(s) could not be drawn\n  - ${failed.join('\n  - ')}`);
await run(['export', path.join(ex, HERO + '.drawio'), '--page', '1', '--transparent', '-o', path.join(pics, HERO + '-transparent.svg')]);
need(path.join(pics, HERO + '-transparent.svg'));
await run(['export', path.join(ex, HERO + '.drawio'), '--page', '1', '--theme', 'dark', '--transparent', '-o', path.join(pics, HERO + '-dark-transparent.svg')]);
need(path.join(pics, HERO + '-dark-transparent.svg'));
console.log(`diagrams: ${types.length + 2} drawn in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

/* 3. addresses of earlier releases: previews/<type>.png and the renamed types */
// The PNGs are committed (img/previews, made by scripts/previews.mjs). The site itself only uses the SVGs above.
// The WebP pictures of the gallery cards (img/cards) and those the main page and the guides show first (img/main) are made and checked the same way.
const hash = (...files) => { const h = crypto.createHash('sha256'); for (const f of files) h.update(fs.readFileSync(path.join(pics, f))); return h.digest('hex').slice(0, 16); };
const names = types.map((t) => t.name), CARD = ['', '@2x', '-dark', '-dark@2x'], MAIN = ['-1200', '-1800', '-dark-1200', '-dark-1800'], main = [...names, 'how-it-works'];
const read = (d) => { const f = path.join(here, 'img', d, 'source.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; };
const has = (...p) => fs.existsSync(path.join(here, 'img', ...p));
const stale = () => {
  const png = read('previews'), card = read('cards'), first = read('main');
  return main.filter((n) => png[n] !== hash(n + '.svg') || !has('previews', n + '.png')
    || (n !== 'how-it-works' && (card[n] !== hash(n + '.svg', n + '-dark.svg') || CARD.some((x) => !has('cards', n + x + '.webp'))))
    || first[n] !== hash(n + '.svg', n + '-dark.svg') || MAIN.some((x) => !has('main', n + x + '.webp')));
};
if (stale().length) {
  console.log(`previews: ${stale().length} picture(s) are older than their diagram, drawing them again`);
  try { execFileSync(process.execPath, [path.join(here, 'scripts', 'previews.mjs'), '--skill', skill, ...stale()], { stdio: 'inherit' }); } catch { /* checked next */ }
  if (stale().length) die(`preview pictures missing or out of date: ${stale().join(', ')}. Run: node scripts/previews.mjs --skill <skill> (needs Chrome or Edge), then commit img/previews, img/cards and img/main.`);
}
for (const n of main) for (const x of MAIN) fs.copyFileSync(path.join(here, 'img', 'main', n + x + '.webp'), path.join(dir('main'), n + x + '.webp'));
// from here on the pictures carry small fonts. Not before: the hashes above are of the drawings as the skill makes them
const slim = slimmer(path.join(here, 'parts', 'fonts'));
for (const d of [pics, hero]) for (const f of fs.readdirSync(d).filter((n) => n.endsWith('.svg'))) {
  const r = slim(fs.readFileSync(path.join(d, f), 'utf8')); fs.writeFileSync(path.join(d, f), r.svg);
  if (r.kept.length) console.log(`warning: ${f} keeps the whole font (${r.kept.join(', ')}): a character is missing in parts/fonts, see scripts/small-fonts.py`);
}
for (const n of names) for (const x of CARD) fs.copyFileSync(path.join(here, 'img', 'cards', n + x + '.webp'), path.join(dir('cards'), n + x + '.webp'));
copyDir(path.join(here, 'img', 'previews'), dir('previews'), (n) => n.endsWith('.png') && n !== 'how-it-works.png');
fs.copyFileSync(path.join(here, 'img', 'previews', 'how-it-works.png'), path.join(out, 'how-it-works.png'));
for (const [old, now] of Object.entries(RETIRED)) {
  if (types.some((t) => t.name === old)) continue; // the name came back
  if (!types.some((t) => t.name === now)) die(`"${old}" should redirect to "${now}", which is not a type any more: update RETIRED in scripts/build.mjs`);
  fs.writeFileSync(path.join(ex, old + '.html'), `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Moved to ${now}</title><meta name="robots" content="noindex"><link rel="canonical" href="https://archistry.dev/examples/${now}.html"><meta http-equiv="refresh" content="0; url=${now}.html"></head><body><p>This diagram type is now <a href="${now}.html">${now}</a>.</p></body></html>\n`);
  for (const x of ['.json', '.drawio']) fs.copyFileSync(path.join(ex, now + x), path.join(ex, old + x));
  fs.copyFileSync(path.join(out, 'previews', now + '.png'), path.join(out, 'previews', old + '.png'));
}

/* 4. data.js: every type, their asks and picture sizes (a classic script, so the page also opens from file://) */
const label = (n) => (n[0].toUpperCase() + n.slice(1).replace(/-/g, ' ')).replace(/\boauth\b/i, 'OAuth').replace(/\braci\b/i, 'RACI').replace(/\bdevops\b/i, 'DevOps').replace(/\bdata cloud\b/i, 'Data Cloud').replace(/\bsalesforce\b/i, 'Salesforce').replace('Fit gap', 'Fit-gap').replace('Omni channel', 'Omni-Channel').replace(/^Process hierarchy$/, 'Business process hierarchy'); // the last one: beside its detail and overview on the site; the skill still calls it process-hierarchy
// the site lists the types stage by stage and inside a stage by the name people see, so a new type falls into place by itself
// one exception: the business process maps go from the big picture to the detail
const ZOOM = ['Business process hierarchy', 'Business process overview', 'Business process detail'], place = (n) => (ZOOM.includes(n) ? 'Business process ' + ZOOM.indexOf(n) : n);
const byName = (a, b) => place(a).localeCompare(place(b), 'en', { sensitivity: 'base', numeric: true });
const list = types.map((t) => ({ name: t.name, label: label(t.name), stage: t.stage, engine: t.engine, question: t.answers, ask: ASKS[t.name] || '', aliases: t.aliases || [], ...svgSize(path.join(pics, t.name + '.svg')) })).sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage) || byName(a.label, b.label));
fs.writeFileSync(path.join(out, 'data.js'), `/* generated by scripts/build.mjs from the skill repo, do not edit */\nwindow.ARCHISTRY = ${JSON.stringify({ version, stages: STAGES, types: list, engines })};\n`);
fs.writeFileSync(path.join(out, '.nojekyll'), '');

/* 5. the html pages: {{TYPES}}, {{ENGINES}}, {{VERSION}}, {{ASK name}} and {{STAGE name}} for a type's prompt and stage,
      and {{PIC name|alt|sizes-hint}} for a picture in both themes */
// the engine leaves 25 units empty round a diagram: with these two numbers the page can lay the diagram itself on a line
const MARGIN = 25, fit = (w) => `style="--k:${(w / (w - 2 * MARGIN)).toFixed(5)};--o:${(MARGIN / (w - 2 * MARGIN)).toFixed(5)}"`;
const hs = svgSize(path.join(hero, HERO + '.svg')), heroSize = `width="${hs.w}" height="${hs.h}" ${fit(hs.w)}`;
const TRAILHEAD = 'https://www.salesforce.com/trailblazer/abhishakec'; // footer link on both pages; an empty text leaves it out
const trailhead = TRAILHEAD && `<li><a href="${TRAILHEAD}" target="_blank" rel="noopener"><img src="assets/icons/trailhead.svg" alt="" width="23" height="23" loading="lazy">Trailhead</a></li>`;
const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// the gallery is plain HTML, so it works without JavaScript; a card's picture is a small WebP that fits 520 x 320
const groups = STAGES.map((s) => ({ s, id: s.toLowerCase(), of: list.filter((t) => t.stage === s) }));
const use = (id) => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const card = (t) => {
  const k = Math.min(520 / t.w, 320 / t.h), img = (x) => `<img class="on-${x ? 'dark' : 'light'}" src="cards/${t.name}${x}.webp" srcset="cards/${t.name}${x}.webp 1x, cards/${t.name}${x}@2x.webp 2x" width="${Math.round(t.w * k)}" height="${Math.round(t.h * k)}" alt="${escAttr(t.label)} example" loading="lazy" decoding="async" style="--r:${(t.w / t.h).toFixed(3)}">`;
  const open = `href="examples/${t.name}.html" target="_blank" rel="noopener"`;
  return `        <li class="gcard" id="${t.name}" data-s="${t.stage}" data-find="${escAttr([t.name, ...t.aliases, t.ask].join(' '))}">
          <a class="gcard__pic tone" data-s="${t.stage}" ${open} tabindex="-1">${img('')}${img('-dark')}</a>
          <h3><a href="diagrams/${t.name}/">${t.label}</a></h3>
          <p class="gcard__q">${escAttr(t.question).replace(/\b(as-is|to-be|end-to-end)\b/g, '<span class="nb">$1</span>')}</p>
          <div class="gcard__act"><a class="link" ${open}>Open the diagram<span class="sr">: ${t.label} (new tab)</span> ${use('arrow')}</a><button class="tool" type="button" data-copy="${escAttr(t.ask)}" title="Copy the prompt for this diagram">${use('copy')}<span>Prompt</span><span class="sr">, copy it for ${t.label}</span></button><a class="tool" href="examples/${t.name}.drawio" download title="Download the draw.io file">${use('down')}draw.io<span class="sr"> file of ${t.label}, download</span></a></div>
        </li>`;
};
// a small window for the head of the gallery, on the colour of its stage
const tile = (name) => {
  const t = list.find((x) => x.name === name); if (!t) die(`the gallery head shows "${name}", which the skill does not have`);
  const img = (x) => `<img class="on-${x ? 'dark' : 'light'}" src="cards/${name}${x}@2x.webp" width="${t.w}" height="${t.h}" alt="" decoding="async">`;
  return `<a class="tile tone" data-s="${t.stage}" href="examples/${name}.html" target="_blank" rel="noopener" aria-label="Open the ${t.label} example (new tab)" style="--cw:${t.w - 2 * MARGIN};--ch:${t.h - 2 * MARGIN}"><span class="win win--sm frame__win"><span class="win__bar" aria-hidden="true"><span class="dots"><i></i><i></i><i></i></span></span><span class="tile__view">${img('')}${img('-dark')}</span></span></a>`;
};
const gallery = groups.map((g) => `    <section class="gcat" id="${g.id}" aria-labelledby="h-${g.id}"><div class="wrap">
      <div class="gcat__head"><h2 id="h-${g.id}">${g.s}</h2><span class="stage" data-s="${g.s}">${g.of.length} types</span><p>${ABOUT[g.s] || die(`the gallery has no line for the stage "${g.s}": add it to ABOUT in scripts/build.mjs`)}</p></div>
      <ul class="gcards${g.of.length === 2 || g.of.length === 4 ? ' gcards--two' : ''}">\n${g.of.map(card).join('\n')}\n      </ul>
    </div></section>`).join('\n');
const galleryStages = [{ s: 'All', id: 'all', of: list }, ...groups].map((g) => `<a class="tab" data-s="${g.s}" href="#${g.id}"><small>${g.of.length}</small>${g.s}</a>`).join('');
/* structured data and the guides: one page per type from specs/guides/<type>.json, written by hand */
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const org = { '@type': 'Organization', '@id': SITE + '#org', name: 'Archistry', url: SITE, logo: SITE + 'assets/share.png', sameAs: [REPO] };
const siteLd = json({ '@context': 'https://schema.org', '@graph': [org,
  { '@type': 'WebSite', '@id': SITE + '#site', name: 'Archistry', url: SITE, publisher: { '@id': SITE + '#org' }, inLanguage: 'en' },
  { '@type': 'SoftwareApplication', '@id': SITE + '#app', name: 'Archistry', url: SITE, description: `A free skill for AI agents that draws ${types.length} types of Salesforce diagram as interactive, editable HTML pages, with draw.io files and images on request.`, applicationCategory: 'DeveloperApplication', operatingSystem: 'Windows, macOS, Linux', softwareRequirements: 'Node.js 18 or later', softwareVersion: version, license: 'https://opensource.org/licenses/MIT', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, image: SITE + 'assets/share.png', downloadUrl: REPO, author: { '@type': 'Person', name: 'Abhishake Chandra', url: 'https://github.com/abhishakec' }, publisher: { '@id': SITE + '#org' } },
] });
const DATE = '2026-12-29'; // the day the guides were written; a guide that changes later gets its own "updated"
const guides = Object.fromEntries(list.map((t) => {
  const f = path.join(here, 'specs', 'guides', t.name + '.json');
  if (!fs.existsSync(f)) die(`no guide for "${t.name}": write specs/guides/${t.name}.json (copy the shape of data-model.json)`);
  const g = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!g.lead || g.lead.length > 72) die(`specs/guides/${t.name}.json needs a "lead" of at most 72 characters: the one line under the title`);
  for (const r of g.related) if (!list.some((x) => x.name === r)) die(`the guide "${t.name}" names "${r}" as related, which is not a type`);
  return [t.name, { updated: DATE, ...g }];
}));
/* a page two folders down: every local address starts from the root of the site */
const deeper = (html) => html.replace(/\b(href|src|data-src|data-svg|data-lottie)="(?!https?:|#|\/|mailto:|data:)(?:\.\/)?([^"]*)"/g, '$1="../../$2"').replace(/\bsrcset="([^"]*)"/g, (_, v) => `srcset="${v.split(/,\s*/).map((x) => '../../' + x).join(', ')}"`);
const footer = fs.readFileSync(path.join(here, 'parts', 'footer.html'), 'utf8');
const guidePage = fs.readFileSync(path.join(here, 'parts', 'diagram.html'), 'utf8').replace('{{FOOTER}}', () => footer).replaceAll('{{HOME}}', './').replaceAll('{{TRAILHEAD}}', trailhead).replaceAll('{{TYPES}}', types.length);
const pngSize = (file) => { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
for (const t of list) {
  const g = guides[t.name], url = `${SITE}diagrams/${t.name}/`, png = pngSize(path.join(here, 'img', 'previews', t.name + '.png')), alt = `${g.h1}: example drawn with Archistry`;
  const pairs = (a) => a.map(([k, v]) => `<div><dt>${escAttr(k)}</dt><dd>${escAttr(v)}</dd></div>`).join('');
  const pic = (x) => `<picture><source media="(min-width: 701px)" srcset="main/${t.name}${x}-1200.webp 1x, main/${t.name}${x}-1800.webp 1.5x"><img class="on-${x ? 'dark' : 'light'}" src="main/${t.name}${x}-1200.webp" data-svg="pics/${t.name}${x}.svg" width="${t.w}" height="${t.h}" style="--ar:${(t.w / t.h).toFixed(4)};--w:${t.w}px" alt="${escAttr(alt)}" decoding="async"${x ? ' loading="lazy"' : ' fetchpriority="high"'}></picture>`;
  const ld = json({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'TechArticle', headline: g.h1, description: g.description, url, mainEntityOfPage: url, inLanguage: 'en', dateModified: g.updated, datePublished: DATE, image: { '@type': 'ImageObject', url: `${SITE}previews/${t.name}.png`, width: png.w, height: png.h }, author: { '@id': SITE + '#org' }, publisher: org, about: t.label },
    { '@type': 'BreadcrumbList', itemListElement: [['Home', SITE], ['Diagrams', SITE + 'gallery.html'], [t.label, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
  ] });
  const v = { ...Object.fromEntries(['title', 'description', 'h1', 'lead', 'answer', 'read', 'updated'].map((k) => [k, escAttr(g[k])])), name: t.name, label: t.label, stage: t.stage, stageid: t.stage.toLowerCase(), ask: escAttr(t.ask), alt: escAttr(alt), ogw: png.w, ogh: png.h, ld,
    picture: pic('') + pic('-dark'), when: g.when.map((x) => `<li>${escAttr(x)}</li>`).join(''), include: pairs(g.include), mistakes: pairs(g.mistakes),
    faq: g.faq.map(([q, a]) => `<h3>${escAttr(q)}</h3><p>${escAttr(a)}</p>`).join(''), related: g.related.map((r) => card(list.find((x) => x.name === r))).join('\n'),
    updatedtext: new Date(g.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  const html = deeper(guidePage.replace(/\{\{G (\w+)\}\}/g, (_, k) => v[k] ?? die(`parts/diagram.html asks for "${k}"`)));
  const left = html.match(/\{\{[^}]*\}\}/); if (left) die(`the guide ${t.name} still holds ${left[0]}`);
  fs.writeFileSync(path.join(dir(`diagrams/${t.name}`), 'index.html'), html);
  // the live example is the same subject without words: it points search engines to its guide
  const file = path.join(ex, t.name + '.html'), page = fs.readFileSync(file, 'utf8');
  if (!page.includes('</title>')) die(`examples/${t.name}.html has no title`);
  fs.writeFileSync(file, page.replace('</title>', () => `</title>\n<link rel="canonical" href="${url}">`));
}
fs.writeFileSync(path.join(dir('diagrams'), 'index.html'), `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Salesforce diagram examples</title><link rel="canonical" href="${SITE}gallery.html"><meta http-equiv="refresh" content="0; url=../gallery.html"></head><body><p><a href="../gallery.html">All ${types.length} diagram types</a></p></body></html>\n`);

/* for AI agents: llms.txt (an index), llms-full.txt (everything) and each guide as Markdown */
const mdGuide = (t, top = '#') => { const g = guides[t.name], li = (a) => a.map(([k, v]) => `- **${k}**: ${v}`).join('\n'); return `${top} ${g.h1}

${g.answer}

- Type name: \`${t.name}\`${t.aliases.length ? ` (also found as ${t.aliases.join(', ')})` : ''}
- Project stage: ${t.stage}
- Page: ${SITE}diagrams/${t.name}/
- Live example: ${SITE}examples/${t.name}.html
- draw.io file: ${SITE}examples/${t.name}.drawio
- Example spec (JSON): ${SITE}examples/${t.name}.json

${top}# When to use it

${g.when.map((x) => '- ' + x).join('\n')}

${top}# What to include

${li(g.include)}

${top}# How to read the example

${g.read}

${top}# Common mistakes

${li(g.mistakes)}

${top}# Questions

${g.faq.map(([q, a]) => `**${q}** ${a}`).join('\n\n')}

${top}# Example prompt

> ${t.ask}
`; };
for (const t of list) fs.writeFileSync(path.join(out, 'diagrams', t.name + '.md'), mdGuide(t) + `\nAll diagram types: ${SITE}llms.txt\n`);
const llmsHead = `# Archistry

> Archistry is a free, MIT-licensed skill that lets an AI agent draw Salesforce diagrams from a plain request. It covers ${types.length} diagram types, from stakeholder maps to cutover plans. By default it makes one interactive HTML diagram that can be edited in the browser. draw.io, PNG, JPG and SVG files are made only when the user explicitly asks for them.

- Current version: ${version}
- Needs Node.js 18 or later. There is nothing to npm install. PNG and JPG export uses an installed Chrome, Edge or Chromium.
- Works with agents that read a skill folder or an instructions file and can run Node, such as Claude Code, Codex, Antigravity, Copilot and Cursor.
- The build runs on the user's machine. The HTML pages make no network requests.
- The agent writes a short JSON spec. The engine places the boxes, routes the connectors, checks the result and writes the files.
- An independent community project, not made or endorsed by Salesforce.

Install: \`npx skills add abhishakec/archistry\`
Update: \`npx skills update\`
Then ask, for example: "${ASKS['data-model']}"
`;
const index = groups.map((g) => `## ${g.s} diagrams\n\n${g.of.map((t) => `- [${t.label}](${SITE}diagrams/${t.name}.md): ${t.question}`).join('\n')}`).join('\n\n');
fs.writeFileSync(path.join(out, 'llms.txt'), `${llmsHead}
## Documentation

- [Skill instructions](https://raw.githubusercontent.com/abhishakec/archistry/main/SKILL.md): how an agent picks a type, writes the spec, builds and checks a diagram
- [README](https://raw.githubusercontent.com/abhishakec/archistry/main/README.md): install, commands and examples
- [All guides in one file](${SITE}llms-full.txt): every diagram guide as one Markdown file

${index}

## Optional

- [Changelog](${SITE}changelog.html): what changed in each release
- [Gallery](${SITE}gallery.html): all ${types.length} examples with pictures
- [Source code](${REPO}): the skill on GitHub
`);
fs.writeFileSync(path.join(out, 'llms-full.txt'), `${llmsHead}\n${list.map((t) => mdGuide(t, '##')).join('\n---\n\n')}`);

/* the sitemap: dates only where the site knows them */
const day = (d) => (d ? `<lastmod>${d}</lastmod>` : '');
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${[['', ''], ['gallery.html', ''], ['changelog.html', ''], ...list.map((t) => [`diagrams/${t.name}/`, guides[t.name].updated, t.name])].map(([u, d, n]) => `  <url><loc>${SITE}${u}</loc>${day(d)}${n ? `<image:image><image:loc>${SITE}previews/${n}.png</image:loc></image:image>` : ''}</url>`).join('\n')}\n</urlset>\n`);

for (const f of PAGES) {
  let html = fs.readFileSync(path.join(here, f), 'utf8').replace('{{FOOTER}}', () => fs.readFileSync(path.join(here, 'parts', 'footer.html'), 'utf8')).replaceAll('{{HOME}}', f === 'index.html' ? '' : './'); // one footer for all pages
  html = html.replace(/\{\{PIC ([\w-]+)\|([^}]*)\}\}/g, (_, name, alt) => {
    const file = path.join(pics, name + '.svg');
    if (!fs.existsSync(file)) die(`${f} shows "${name}", which was not drawn`);
    const { w, h } = svgSize(file), a = `width="${w}" height="${h}" alt="${escAttr(alt)}" loading="lazy" decoding="async" sizes="auto, (max-width: 700px) 92vw, 820px" ${fit(w)}`, set = (x) => `src="main/${name}${x}-1200.webp" srcset="main/${name}${x}-1200.webp 1200w, main/${name}${x}-1800.webp 1800w"`;
    return `<img class="on-light" ${set('')} ${a}><img class="on-dark" ${set('-dark')} ${a}>`;
  }).replace(/\{\{(ASK|STAGE) ([\w-]+)\}\}/g, (_, key, name) => {
    const t = list.find((x) => x.name === name); if (!t) die(`${f} names the type "${name}", which the skill does not have`);
    return escAttr(key === 'ASK' ? t.ask : t.stage);
  }).replace(/\{\{TILE ([\w-]+)\}\}/g, (_, name) => tile(name)).replace('{{SITE_LD}}', () => siteLd).replace('{{LATEST}}', () => RELEASES.card(latest)).replace('{{RELEASES_SIG}}', RELEASES.sig(releases))
    .replace('{{RELEASES}}', () => RELEASES.list(releases) || '<p class="rel__empty"><a href="https://github.com/abhishakec/archistry/releases">Read the releases on GitHub</a>.</p>')
    .replaceAll('{{GALLERY_STAGES}}', galleryStages).replace('{{GALLERY}}', () => gallery).replaceAll('{{TRAILHEAD}}', trailhead).replaceAll('{{HERO_SIZE}}', heroSize).replaceAll('{{TYPES}}', types.length).replaceAll('{{ENGINES}}', engines).replaceAll('{{VERSION}}', version.replace(/\.0$/, ''));
  const left = html.match(/\{\{[^}]*\}\}/);
  if (left) die(`${f} still holds ${left[0]}`);
  fs.writeFileSync(path.join(out, f), html);
}

/* links to other sites open in a new tab, on every page, and say so to screen readers */
const newTab = (html) => html.replace(/<a\b([^>]*\bhref="https?:\/\/(?!archistry\.dev)[^"]*"[^>]*)>([\s\S]*?)<\/a>/g, (all, attrs, inner) => {
  if (/\btarget=/.test(attrs)) return all;
  const named = /\baria-label="/.test(attrs);
  return `<a${named ? attrs.replace(/\baria-label="([^"]*)"/, 'aria-label="$1 (opens in a new tab)"') : attrs} target="_blank" rel="noopener">${inner}${named ? '' : '<span class="sr"> (new tab)</span>'}</a>`;
});
for (const f of fs.readdirSync(out, { recursive: true }).map(String)) {
  if (!f.endsWith('.html') || /^examples[\\/]/.test(f)) continue;
  const file = path.join(out, f), html = fs.readFileSync(file, 'utf8'), done = newTab(html);
  if (done !== html) fs.writeFileSync(file, done);
}

/* 6. every local file the pages name must exist */
for (const f of [...PAGES, ...list.map((t) => `diagrams/${t.name}/index.html`)]) {
  for (const m of fs.readFileSync(path.join(out, f), 'utf8').matchAll(/\b(?:src|href|data-src|data-static|data-flow)="([^"#?:]+)(?:[#?][^"]*)?"/g)) {
    let p = m[1].startsWith('/') ? m[1].slice(1) : path.posix.join(path.posix.dirname(f), m[1]);
    if (/(^|\/)$|^\.\/?$/.test(p) || p === '') p = path.posix.join(p, 'index.html');
    if (!fs.existsSync(path.join(out, p))) die(`${f} links to ${m[1]}, which is not in the build`);
  }
}

/* 7. the gallery shows exactly the skill's types: names, stages, counts and links; it and the explorer on the start page
      list them in one order, by name inside each stage */
{
  const html = fs.readFileSync(path.join(out, 'gallery.html'), 'utf8'), bad = [];
  const same = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };
  const all = (re, s = html) => [...s.matchAll(re)].map((m) => m[1]);
  const per = STAGES.map((s) => types.filter((t) => t.stage === s)), shown = all(/<li class="gcard" id="([^"]+)"/g);
  same('types', [...shown].sort(), types.map((t) => t.name).sort());
  const data = {}; new Function('window', fs.readFileSync(path.join(out, 'data.js'), 'utf8'))(data);
  same('order in the gallery and on the start page', shown, data.ARCHISTRY.types.map((t) => t.name));
  for (const m of html.matchAll(/<section class="gcat" id="([^"]+)"([\s\S]*?)<\/section>/g)) { const h = all(/<h3><a [^>]*>([^<]+)<\/a><\/h3>/g, m[2]); if (!h.length) bad.push(`no names found in ${m[1]}`); same(`names in ${m[1]} from A to Z`, h, [...h].sort(byName)); }
  same('number of types', per.flat().length, types.length);
  same('counts on the pills', all(/<small>(\d+)<\/small>/g).map(Number), [types.length, ...per.map((p) => p.length)]);
  same('counts beside the headings', all(/<span class="stage"[^>]*>(\d+) types/g).map(Number), per.map((p) => p.length));
  same('count in the title', Number(all(/<h1>(\d+) /g)[0]), types.length);
  for (const [n, body] of [...html.matchAll(/<li class="gcard" id="([^"]+)"([\s\S]*?)<\/li>/g)].map((m) => [m[1], m[2]])) {
    same(`links of ${n}`, all(/href="(examples\/[^"]+)"/g, body), [`examples/${n}.html`, `examples/${n}.html`, `examples/${n}.drawio`]);
    for (const p of [...all(/href="(examples\/[^"]+)"/g, body), ...all(/(cards\/[\w@-]+\.webp)/g, body)]) if (!fs.existsSync(path.join(out, p)) || fs.statSync(path.join(out, p)).size < 500) bad.push(`${n}: ${p} is missing or empty`);
  }
  const ids = all(/\sid="([^"]+)"/g); same('ids used twice', ids.filter((x, i) => ids.indexOf(x) !== i), []);
  if (bad.length) die('gallery.html does not match the skill\n  - ' + bad.join('\n  - '));
}

let files = 0;
const bytes = (function size(d) { return fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => { if (e.isDirectory()) return s + size(path.join(d, e.name)); files++; return s + fs.statSync(path.join(d, e.name)).size; }, 0); })(out);
console.log(`built _site/  ·  ${files} files  ·  ${(bytes / 1048576).toFixed(1)} MB  ·  ${list.length} types, ${engines} engines  ·  skill ${version} from ${path.relative(here, skill) || '.'}`);

/* 8. optional preview server */
const si = process.argv.indexOf('--serve');
if (si > -1) {
  const port = Number(process.argv[si + 1]) || 4173;
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.drawio': 'application/xml', '.xml': 'application/xml', '.txt': 'text/plain' };
  http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(out, p);
    if (!file.startsWith(out + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(out, '404.html')));
    }
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', () => console.log(`preview: http://127.0.0.1:${port}/  (Ctrl+C to stop)`));
}
