# Contributing

Thanks for helping. NameForge is small on purpose: plain JavaScript, no framework, one build script.

## Setup

```bash
git clone https://github.com/Yousef-Dev921/nameforge.git
cd nameforge
npm install
npm run build && python3 -m http.server 8137 --directory dist   # then open http://localhost:8137
npm run check          # lint + format check + tests; run before every pull request
```

Node 20 or newer. `npm run format` fixes formatting.

## Where things live

[docs/architecture.md](docs/architecture.md) explains the pipeline. In short: geometry is in `src/core` (pure functions, tested
in Node), the app is in `src/app`, the optional printer bridge is in `bridge/`.

## Ways to contribute

- **A language.** Copy the `en` dictionary in `src/app/i18n.js`, translate every key, register it in `LANGS`. Right-to-left
  languages work out of the box (the CSS uses logical properties).
- **A product.** Add an entry to `PRODUCTS` / `STYLES` in `src/core/products.js`, write `src/core/builders/<name>.js`, register it
  in `src/core/generate.js`, add translations, and make `npm test` cover it (the geometry tests iterate over `STYLES`).
- **A font.** Open-licence only (OFL or similar). Add the file and its licence under `assets/fonts/`, an entry in `fonts.json`,
  and run `node scripts/gen-notices.mjs`.
- **A printer profile.** Add it to `src/core/printers.js` with the published build volume.
- **A bug report.** For print problems, the print-problem template asks for exactly what helps (printer, slicer, photo).

## Rules of thumb

- A printed dimension or default is a product decision: say why in the pull request and, if you can, show a sliced result.
- Every height must stay a multiple of the layer height; every part must stay closed and supportless. The tests check this.
- UI strings go through `t()` in both languages; no hard-coded English in the UI.
- Escape anything user-supplied before it reaches `innerHTML` (`esc()`).
- Keep the app working offline and from a single file; no runtime network requests.
- If you change estimates, re-run `npm run verify:slicing` (needs Bambu Studio or OrcaSlicer) and update the numbers in `docs/printing.md`.

## Commits and pull requests

Small, focused pull requests with a clear title. CI must be green. By contributing you agree your work is released under the
[MIT licence](LICENSE).
