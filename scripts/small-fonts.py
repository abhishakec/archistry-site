#!/usr/bin/env python3
"""Makes the small fonts of the site. Run it only when the skill's fonts change; commit the result (the build needs no Python).

    pip install fonttools brotli
    python scripts/small-fonts.py <path to the archistry skill repo>

assets/fonts/*.woff2   the page's own fonts, every character, smaller than the WOFF files of the skill
parts/fonts/*.woff2    the fonts inside the diagram pictures, only the characters that diagrams use
parts/fonts/fonts.json which original each one stands in for, and the characters it holds (build.mjs reads it)
"""
import hashlib, io, json, pathlib, sys
from fontTools import subset
from fontTools.ttLib import TTFont

here = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1]) / 'docs' / 'brand' / 'fonts'
ASCII = ''.join(map(chr, range(32, 127)))
TEXT = ASCII + '\u00a0«·»–—‘’“”•…→▸✓×'
CAPS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 &-/.,()+:\u00a0'


def small(name, chars=None):
    font = TTFont(src / name)
    have = set(font.getBestCmap())
    o = subset.Options()
    o.flavor, o.hinting = 'woff2', False
    s = subset.Subsetter(o)
    s.populate(unicodes=[c for c in have if chars is None or chr(c) in chars])
    s.subset(font)
    font.flavor = 'woff2'
    b = io.BytesIO()
    font.save(b)
    return b.getvalue()


def put(folder, name, data):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(data)
    print(f'{len(data):6} {folder.name}/{name}')


for n in ('sora-latin-700', 'inter-latin-400', 'inter-latin-600', 'jetbrains-mono-latin-500'):
    put(here / 'assets' / 'fonts', n + '.woff2', small(n + '-normal.woff'))
faces = []
for n, sets in (('inter-latin-400', {'text': TEXT}), ('inter-latin-600', {'text': TEXT}), ('jetbrains-mono-latin-500', {'caps': CAPS, 'text': TEXT})):
    of = hashlib.sha256((src / (n + '-normal.woff')).read_bytes()).hexdigest()[:16]
    for k, chars in sets.items():
        put(here / 'parts' / 'fonts', f'{n}-{k}.woff2', small(n + '-normal.woff', chars))
        faces.append({'of': of, 'file': f'{n}-{k}.woff2', 'chars': chars})
(here / 'parts' / 'fonts' / 'fonts.json').write_text(json.dumps(faces, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
