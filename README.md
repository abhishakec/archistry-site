# Archistry website

The guide and live demo for **[Archistry](https://github.com/abhishakec/archistry)**, the Salesforce diagram skill for AI agents.

**Live site:** https://archistry.dev/

This is a separate repository on purpose: installing the skill (`git clone .../archistry`) never downloads the website.
When it builds, the site takes the example specs from the skill repo and draws all 50 diagram types with the skill itself, in light and dark, so the pictures always match the live pages.

## Build and preview

You need Node.js 18 or later. There are no dependencies.

```bash
git clone https://github.com/abhishakec/archistry.git skill        # the skill repo, next to this one
node scripts/build.mjs --skill skill --serve                       # builds _site/ and serves http://127.0.0.1:4173/
```

`--skill` also accepts any other path to a clone of the skill repo (or set `ARCHISTRY_SKILL`). The build asks GitHub for the releases; without a connection, pass a saved `releases.json` with `--releases <file>`.

## Publish

GitHub Pages is set to **GitHub Actions** as its source. `.github/workflows/pages.yml` checks out this repo and the skill repo, runs `node scripts/build.mjs --skill skill`, and deploys `_site/`.
It runs on every push to `main`, every 6 hours (to pick up new examples and releases) and on demand from the Actions tab.

## What is here

| Path | What |
|---|---|
| `index.html`, `gallery.html`, `changelog.html`, `404.html` | The pages. `{{TYPES}}`, `{{ENGINES}}`, `{{VERSION}}` and `{{PIC name\|alt}}` are filled in by the build |
| `assets/` | `style.css`, `app.js`, `changelog.js`, agent logos and `share.png` (the picture shown when a link is shared) |
| `parts/` | The footer, one for all pages |
| `specs/` | The spec of the "how it works" diagram |
| `specs/guides/` | The text of the guide page of each diagram type, one JSON file per type. The build stops when a type has none. `lead` is the one line under the title, 72 characters at most. Set `updated` (yyyy-mm-dd) when you change a guide |
| `parts/diagram.html` | The template of the guide pages, `/diagrams/<type>/` |
| `img/previews/` | PNG previews, and `source.json` with a hash of the drawing each one came from |
| `img/cards/` | Small WebP pictures for the gallery cards, light and dark, with the same kind of `source.json` |
| `<32 characters>.txt` | The IndexNow key. It is public by design: it tells Bing and others that the deploy may announce pages |
| `scripts/build.mjs` | Draws every diagram and assembles `_site/`. Also writes `sitemap.xml`, `llms.txt`, `llms-full.txt` and a Markdown copy of each guide. Stops when the gallery does not match the skill's types |
| `img/main/` | The WebP pictures the main page and the guide pages show first, light and dark, with the same kind of `source.json` |
| `parts/fonts/`, `assets/fonts/` | Small fonts: inside the diagram pictures, and for the pages |
| `scripts/previews.mjs` | Draws the PNG previews, the gallery cards and the first pictures (needs Edge, Chrome or Chromium) |
| `scripts/slim-svg.mjs` | Swaps the whole fonts inside every diagram SVG for small ones: about 130 KB becomes about 40 KB |
| `scripts/small-fonts.py` | Makes the small fonts. Only needed when the fonts of the skill change |

Every diagram on the site uses the header card.

## When an example changes in the skill

The page pictures are SVG and need only Node. The PNG previews and the gallery cards need a browser, so they are kept in this repo. The build compares each one with the drawing it came from. If one is out of date, the build draws it again when it finds a browser, and otherwise stops with `BUILD FAILED`. To fix that, run the build on a computer with Edge or Chrome and commit `img/previews/`, `img/cards/` and `img/main/`.

When a diagram type is renamed or retired, add it to `RETIRED` in `scripts/build.mjs` so that old links keep working.

Built with plain HTML, CSS and JavaScript: no framework, no build tooling beyond the Node script, works offline once loaded, light and dark themes, keyboard and reduced-motion friendly.

## Licence

MIT, see [LICENSE](LICENSE). Diagram examples, icons and logo come from the [skill repo](https://github.com/abhishakec/archistry) and keep its terms (see its `THIRD-PARTY-NOTICES.md`). Fonts: Sora, Inter and JetBrains Mono under the SIL Open Font License 1.1 (licence texts in this repo).
Salesforce, Agentforce, Data Cloud and MuleSoft are trademarks of Salesforce, Inc. Google Antigravity and Gemini are trademarks of Google LLC. This is an unofficial community project.

## Third-party

- Overview card icon animations (grid, edit, image, shield, database, lock): useAnimations Lottie icons (MIT), `assets/icons/`.
- GitHub icon animation: useAnimations "github" Lottie (MIT), `assets/github.json`, played with lottie-web 5.12.2 light build (MIT), `assets/vendor/`.
- Antigravity logo: the product symbol from the Google Antigravity press assets (https://antigravity.google/press), unchanged, `assets/icons/agents/antigravity.svg`.
- Trailhead icon: from salesforce.com, as in the skill repo, unchanged, `assets/icons/trailhead.svg`. Trailhead is a trademark of Salesforce, Inc.
