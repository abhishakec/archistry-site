// Makes the diagram pictures light to download. The skill puts four whole fonts into every SVG so that it looks the same
// anywhere: about 120 KB of a 130 KB download. Here each font is swapped for one with only the characters diagrams use
// (parts/fonts, made by scripts/small-fonts.py) and a font the picture never uses is left out.
// When a picture has a character or a font these do not cover, it keeps the original: never a missing letter.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m));
const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];

/* the characters written in each font: Map of "family|weight" -> Set */
export function used(svg) {
  const body = svg.replace(/<style[\s\S]*?<\/style>/g, '').replace(/"data:[^"]*"/g, '""'), out = new Map(), stack = [{ family: '', weight: 400 }];
  for (const [, tag, text] of body.matchAll(/(<[^>]+>)([^<]*)/g)) {
    const top = stack[stack.length - 1];
    if (tag.startsWith('</')) stack.pop();
    else if (!/^<[!?]/.test(tag) && !tag.endsWith('/>')) {
      if (/\sstyle="[^"]*font/.test(tag)) return null; // written in a way this does not read
      const w = attr(tag, 'font-weight'), f = attr(tag, 'font-family');
      stack.push({ family: f ? f.split(',')[0].replace(/['"]|&quot;|&apos;/g, '').trim() : top.family, weight: !w ? top.weight : w === 'bold' ? 700 : w === 'normal' ? 400 : +w });
    }
    if (!text) continue;
    const now = stack[stack.length - 1]; if (!now) continue;
    const k = now.family + '|' + now.weight; if (!out.has(k)) out.set(k, new Set());
    for (const c of plain(text)) if (c >= ' ') out.get(k).add(c);
  }
  return out;
}

export function slimmer(dir) {
  const faces = JSON.parse(fs.readFileSync(path.join(dir, 'fonts.json'), 'utf8')).map((f) => ({ ...f, chars: new Set(f.chars), data: fs.readFileSync(path.join(dir, f.file)).toString('base64') }));
  const ids = new Map(), id = (b64) => ids.get(b64) ?? ids.set(b64, crypto.createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex').slice(0, 16)).get(b64);
  /* -> { svg, kept: [fonts that had to stay whole] } */
  return (svg) => {
    const kept = [], use = used(svg);
    if (!use || !svg.includes('<style data-archistry-fonts="1">')) return { svg, kept: ['all'] };
    const small = svg.replace(/@font-face\{([^{}]*)\}/g, (rule, css) => {
      const family = css.match(/font-family:'([^']+)'/)[1], [lo, hi = lo] = css.match(/font-weight:([\d ]+)/)[1].trim().split(' ').map(Number), b64 = css.match(/base64,([^)]+)\)/)[1];
      const mine = [...use].filter(([k]) => k.startsWith(family + '|')), odd = mine.some(([k]) => ![400, 600, 700].includes(+k.split('|')[1]));
      const chars = new Set(mine.filter(([k]) => { const w = +k.split('|')[1]; return (w >= lo && w <= hi) || (family === 'JetBrains Mono') || odd; }).flatMap(([, s]) => [...s]));
      if (!chars.size) return '';
      const f = faces.find((x) => x.of === id(b64) && [...chars].every((c) => x.chars.has(c)));
      if (!f) { kept.push(`${family} ${lo}`); return rule; }
      return rule.replace(/url\([^)]*\) format\('woff'\)/, () => `url(data:font/woff2;base64,${f.data}) format('woff2')`);
    });
    return { svg: small.replace('data-archistry-fonts="1"', 'data-archistry-fonts="small"'), kept };
  };
}
