# NameForge

Print-ready 3D names in **Arabic and Latin**: keychains, bag tags, bookmarks and desk nameplates, exported as STL or 3MF.
It runs in your browser, offline, and nothing you type is uploaded.

**English** · [العربية](README.ar.md)

**[Open NameForge →](https://yousef-dev921.github.io/nameforge/)**

![NameForge in English: four keychain designs with live 3D previews, size and price](docs/img/studio-en.jpg)

## Why NameForge

- **Real Arabic.** Text is shaped with HarfBuzz (joined letters, ligatures, correct right-to-left, Arabic mixed with English)
  and turned into outlines before the model is built, so there are no missing fonts and no disconnected letters.
- **Built to print.** Single colour, flat on the plate, no supports. Every height is a multiple of your layer height,
  thin strokes are thickened or flagged, and every part is a closed solid. Parts have been sliced with a real slicer
  ([details](docs/printing.md)).
- **Private and offline.** One HTML file with the fonts and the shaping engine inside. The page's security policy blocks
  requests to other servers.
- **Arabic and English interface**, right-to-left and left-to-right, light and dark.
- **Open.** MIT licensed, no account, no tracking.

## What you can make

| Product        | Styles                               | Notes                                                                                               |
| -------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Keychain       | Formal, Artistic, Linked Name, Crazy | Reinforced ring hole. _Linked Name_ is frameless: the letters are joined into one piece with a ring |
| Bag tag        | Classic, Engraved                    | Strap slot with reinforced wall, up to two lines                                                    |
| Bookmark       | Classic, Ribbon                      | Name runs along the strip, tassel hole                                                              |
| Desk nameplate | Raised, Engraved                     | Solid wedge that stands on its own, printed without supports                                        |

Every product has advanced dimensions (hole size, thickness, lettering height, length, slope…), a second line of text,
12 bundled fonts plus your own `.ttf`/`.otf`, an optional symbol, and your own filament colours.

## Features

**Studio**: live, rotatable 3D preview of every style; undo/redo (60 steps); autosave; a projects library;
suggested speed-ups you approve when a part would take too long.

**Business tools**: cost and profit per part (filament, electricity, machine wear, extras), suggested price with manual
override, a simple order list (pending / printing / completed) with CSV export, and a PIN-locked Customer mode for a stall.

**Batch**: paste a list of names, generate them all, and get a ZIP of STL + 3MF files or parts packed onto build plates.

**Send to printers** (optional): a small local [bridge](docs/bridge.md) forwards files to Klipper (Moonraker), OctoPrint
and PrusaLink printers on your network, and has experimental support for Bambu Lab LAN mode. It can slice with your own
slicer first.

**Command line**: `node bin/nameforge.mjs --text "Omar" --style linked` produces the same files without a browser.

## Quick start

Use the [hosted app](https://yousef-dev921.github.io/nameforge/), or download `nameforge-offline.html` from the
[latest release](https://github.com/Yousef-Dev921/nameforge/releases/latest) and open it by double-clicking. It is a single
file and works without a network.

Type a name, pick a design, download the **3MF** (it opens centred on the plate of the printer you chose in Settings) or the
**STL**, and slice as usual.

### From source

```bash
git clone https://github.com/Yousef-Dev921/nameforge.git
cd nameforge
npm install
npm run build        # dist/index.html, the single-file app
npm run check        # lint + formatting + tests
```

### Command line

```bash
node bin/nameforge.mjs --text "عمر" --style wedgeRaised --out out/
node bin/nameforge.mjs --batch names.txt --plate --printer a1mini      # one 3MF per full plate
node bin/nameforge.mjs --list-styles
```

(`npm link` in the project folder installs `nameforge` and `nameforge-bridge` as commands.)

### Printer bridge

```bash
npm run build && npm run bridge       # prints a pairing token and serves the app on http://127.0.0.1:8765
```

See [docs/bridge.md](docs/bridge.md) for printer setup and what has and has not been tested.

## Printing

Designed around a 0.4 mm nozzle, 0.2 mm layers, PLA and a 180 mm plate (Bambu Lab A1 mini), and adjustable for other
printers and nozzles. Suggested slicer settings are in the app (Settings) and in [docs/printing.md](docs/printing.md).

## Verification and limits

- 48 automated tests cover shaping, geometry (closed, supportless, inside the plate), exports, plate packing, the CLI and
  the bridge (against mock printers).
- `npm run verify:slicing` slices parts with Bambu Studio's command line using **Bambu's own A1 mini presets** (0.4 mm nozzle,
  0.20 mm Standard, Bambu PLA Basic). The last full run sliced **120 parts (10 styles × 4 names × 3 sizes) with no failures**;
  print-time estimates were within 5 % on average (ratio to the slicer 0.77–1.12) and filament within 10 %. The time model is
  calibrated for that profile only: use the calibration factor in Settings for other printers. Typical A1 mini times from those
  slices: Formal keychain 15–23 min, Artistic 7–18, Linked Name 6–12, Crazy 16–27, bag tag 36–57, bookmark ~68, desk nameplate 75–110.
- **Not verified**: real printer hardware (no part has been printed by the project's tests), the bridge against real
  printers (only mock servers), Bambu LAN mode, and Safari and Firefox. Treat the first print of a new design as
  a test print.
- Browser storage can be cleared: keep a backup (Settings → Export). The app reminds you after many edits.

## Project layout

```
src/core      geometry, shaping, products, exports, estimates (pure JS, runs in browser and Node)
src/app       the web app (UI, storage, i18n, 3D viewer)
src/worker    the generation worker
bridge/       the optional local printer bridge
bin/          CLI entry points
assets/fonts  bundled fonts and their licences
docs/         architecture, printing, bridge, file format
test/         node:test suite
```

[docs/architecture.md](docs/architecture.md) explains how a name becomes a mesh.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). New languages, products, fonts and printer
profiles are especially useful. Please read the [code of conduct](CODE_OF_CONDUCT.md) and report security problems as
described in [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). Bundled fonts are under the SIL Open Font License 1.1; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
