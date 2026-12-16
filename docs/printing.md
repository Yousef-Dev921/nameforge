# Printing

## Design rules every part follows

| Rule                                                      | Why                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Flat on the bed, nothing overhangs                        | No supports, no bridging, clean first layer                                     |
| Heights are multiples of the layer height                 | Top surfaces land on a layer boundary                                           |
| Strokes ≥ 2 nozzle lines (0.8 mm)                         | Thinner strokes print as a single line or vanish; they are thickened or flagged |
| Specks and pin-holes removed                              | They do not print and leave strings                                             |
| Letters that almost touch are merged                      | No loose fragments                                                              |
| Hole wall ≥ 2.4 mm (3 mm by default) plus a raised collar | Keychains and tags survive being pulled                                         |
| Closed, consistently oriented mesh                        | Every slicer accepts it without repair                                          |
| Single colour                                             | No AMS needed                                                                   |

Defaults assume a 0.4 mm nozzle and 0.2 mm layers; choose another nozzle in Settings and every height snaps to its layer
height (0.1 / 0.2 / 0.3 mm).

## Suggested slicer settings

3 walls, 5 top / 4 bottom layers, 15–20 % gyroid, seam at the back, ironing off, PLA ~210 °C. The app shows the same table in
Settings for the nozzle you chose.

## How the parts are tested

1. **Unit tests** (`npm test`) check every style × size × a set of Arabic, Latin and mixed names: closed mesh, no downward faces
   above the bed, inside the plate, hole wall present, layer heights match the nozzle.
2. **Slicing** (`npm run verify:slicing`) slices parts with Bambu Studio's CLI using Bambu's own A1 mini presets and compares the
   slicer's numbers with the app's. Last full run: 120 parts (10 styles × 4 names × 3 sizes), no failures, layer counts equal
   (within 2 for the sloped nameplate), print time within 5 % on average (slicer/app ratio 0.77–1.12), filament within 10 %.
   An OrcaSlicer engine with an approximate profile (`--engine orca`) is kept as a cross-check.
   Typical times on the A1 mini with those presets (medium size): Formal keychain 15–23 min, Artistic 7–18, Linked Name 6–12,
   Crazy 16–27, bag tag 36–57, bookmark ~68, desk nameplate 75–110. They are longer than a flat-rate guess because small parts spend
   most of their time in solid skin layers and cooling slow-downs; the default 10–15 min target in Settings is therefore a
   goal for the speed-up suggestions, not a promise.
3. **Not covered**: physical prints. The project cannot yet say how strong a tab is or how a given filament behaves. Print one
   sample of a new design before a batch.

## Estimates

Filament uses density × volume × a solid fraction that drops for thick parts (mostly infill). Time is a small model fitted to the
slicer runs above (skin area, wall length, plastic volume, layers; calibrated for 0.4 mm / 0.2 mm). Both are shown as estimates; the slicer's number is the truth.
