# Architecture

NameForge is plain JavaScript with no framework. The same `src/core` runs in the browser (inside a Web Worker), in Node
(CLI, tests, bridge) and produces byte-identical files.

```
text ──► shape.js ──► text.js ──► builders/<product>.js ──► mesh.js ──► export.js
         HarfBuzz     fit, clean    2D slabs per style        triangles    STL / 3MF
         + bidi       polygons
```

## Pipeline

1. **Shaping** (`core/shape.js`). `bidi-js` splits the text into runs and orders them visually; HarfBuzz shapes each run
   (contextual forms, ligatures, mark positioning) and returns glyph outlines. Characters the font lacks are reported, not
   drawn as boxes. Diacritics are stripped by default (`stripMarks`) because they are thinner than a nozzle line.
2. **Text to polygons** (`core/text.js`). Outlines are scaled into the product's ink box (long phrases may grow a little or
   wrap onto two lines), merged with Clipper, cleaned (specks and pin-holes removed, thin strokes thickened) and centred.
3. **Builders** (`core/builders/*.js`). Each product turns the text polygons into a list of **slabs**
   `{z0, z1, region}` where `region` is a 2D Clipper polygon set. Heights are snapped to multiples of the layer height.
4. **Meshing** (`core/mesh.js`). A "layer cake" extruder: side walls for every slab, plus the top/bottom faces where
   neighbouring slabs differ. This yields a closed solid from any stack of regions. `buildMesh(slabs, {slope})` can lift
   every level above the bed by `k·y`, which is how the nameplate wedge keeps a flat underside and a sloped face.
   `repairTJunctions` splits edges so every edge is shared by exactly two triangles.
5. **Estimates** (`core/estimate.js`). Filament, print time, cost and suggested price.
6. **Export** (`core/export.js`, `core/plate.js`). Binary STL; 3MF (one or many objects, placed on the plate); shelf packing
   for batches.

## Products and styles

`core/products.js` is the catalogue (plain data): products, styles, sizes, and the schema of every tunable parameter. The UI's
Advanced panel, the CLI help and the tests are all generated from it. Add a product by adding its entry and a builder
registered in `core/generate.js`.

## Web app

```
src/app/main.js        boot, header, routing (#/studio …), banners
src/app/state.js       job (what is being made), settings, undo/redo, autosave
src/app/storage.js     IndexedDB + localStorage, backups
src/app/engine.js      one Web Worker per card, user fonts
src/app/i18n.js        dictionaries (en, ar), RTL switching
src/app/viewer.js      three.js preview
src/app/bridge.js      client for the optional local bridge
src/app/ui/*           studio, batch, orders, printers, settings, guide, modal
```

State flows one way: UI → `setJob()` → subscribers re-render and ask the engine for new geometry. Results are cached by a key of
everything that affects the shape or the numbers, so switching tabs or product is instant.

### Why a worker and a single file

Generation takes up to a second for complex names. It runs in workers so typing never stalls. The build inlines the worker
source, the HarfBuzz wasm and the fonts into one HTML file (`build.mjs`), so the app works from `file://` and can be passed
around. If a browser refuses blob workers the engine falls back to the main thread.

### Storage

IndexedDB database `nameforge`, store `k`:

| Key      | Contents                                   |
| -------- | ------------------------------------------ |
| `cur`    | the work in progress (autosaved)           |
| `idx`    | projects library index with thumbnails     |
| `p:<id>` | a saved project ([format](file-format.md)) |
| `f:<id>` | a user font                                |
| `orders` | orders                                     |

`localStorage` holds interface preferences only (`nf.*`: language, theme, settings, mode, PIN hash). The app asks for
persistent storage, warns when a write fails or the quota is nearly full, and reminds you to download a backup after many edits.

## Security model

- Content Security Policy: no remote scripts, styles, images or connections; `connect-src` allows only
  `http://127.0.0.1` / `http://localhost` (the optional bridge). Inline script is allowed because the app is one file.
- All user-supplied strings are escaped before they reach `innerHTML`; CSV export neutralises spreadsheet formulas.
- The customer-mode PIN is a deterrent for a busy stall, not access control (it lives in the browser).
- The bridge is separate, localhost-only and token-protected; see [bridge.md](bridge.md).
