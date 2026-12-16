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
2. **Slicing** (`npm run verify:slicing`) slices parts with OrcaSlicer's CLI and compares the slicer's numbers with the app's.
   Last full run: 120 parts (10 styles × 4 names × 3 sizes), no failures, layer counts equal (within 2 for the sloped
   nameplate), filament within 7 % on average (22 % worst), print time within 17 % on average (median ratio 0.91).
   The profile in `scripts/slicer-profiles/` approximates a Bambu A1 mini; it is not Bambu's own preset, so absolute times differ
   on a real machine. Use **Settings → Print-time calibration** once after your first print.
3. **Not covered**: physical prints. The project cannot yet say how strong a tab is or how a given filament behaves. Print one
   sample of a new design before a batch.

## Estimates

Filament uses density × volume × a solid fraction that drops for thick parts (mostly infill). Time is a small model fitted to the
slicer runs above (plastic extruded, layers, wall length). Both are shown as estimates; the slicer's number is the truth.
