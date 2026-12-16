// Print time / filament / cost / price model. All numbers are estimates meant to be calibrated
// against the real slicer (the app has a calibration factor in Settings).
export const DEFAULT_SETTINGS = {
  printer: 'a1mini',
  nozzle: 0.4,
  density: 1.24, // PLA g/cm³
  solidFactor: 0.9, // share of the bounding volume that becomes plastic after infill/shell
  filamentPerKg: 85, // SAR / kg
  powerW: 80, // average printer draw, W
  kwhPrice: 0.18, // SAR / kWh
  ringCost: 0.4, // split ring, SAR
  extrasCost: 0.2, // packaging / tag
  wearPerHour: 1.5, // SAR per printer-hour (wear, failures)
  margin: 400, // % markup on cost
  minPrice: {
    formal: 10,
    artistic: 15,
    crazy: 15,
    linked: 12,
    tagClassic: 15,
    tagEngraved: 15,
    markClassic: 12,
    markRibbon: 12,
    wedgeRaised: 25,
    wedgeEngraved: 25,
  },
  roundStep: 0.5,
  targetMin: 10,
  targetMax: 15, // minutes
  timeFactor: 1, // calibration vs. slicer
  prepMinutes: 3, // heat-up / bed-level (shown separately)
  colors: [
    { id: 'black', name: 'Black', hex: '#1f1f23' },
    { id: 'white', name: 'White', hex: '#f1f1ee' },
    { id: 'red', name: 'Red', hex: '#d63a3a' },
    { id: 'blue', name: 'Blue', hex: '#2f6fe0' },
    { id: 'green', name: 'Green', hex: '#2f9e5f' },
    { id: 'yellow', name: 'Yellow', hex: '#f2c230' },
  ],
};

/**
 * Print time / filament / cost model.
 * Time was fitted to 120 real OrcaSlicer 2.5.4 slices (scripts/verify-slicing.mjs, A1-mini-like profile:
 * 0.2 mm layers, 2 walls, 15 % gyroid, 200-300 mm/s). Mean error 17 % (the old flat-rate model was 58 %).
 * Real printers differ: use the calibration factor in Settings.
 *
 * @param {number} volumeMm3  mesh volume
 * @param {number} layers     layer count
 * @param {number} footprint  area of the first layer (mm²)
 * @param {object} s          settings
 * @param {{wallArea?:number,layer?:number}} [x]  wallArea = total vertical wall area of the part (mm²)
 */
export function estimate(volumeMm3, layers, footprint, s, x = {}) {
  const layer = x.layer || 0.2,
    T = Math.max(layers * layer, 0.01);
  // grams: thin parts are nearly all shell; thick ones (wedges) are mostly sparse infill
  const avgT = footprint > 0 ? volumeMm3 / footprint : 0;
  const solid =
    avgT <= 3.6 ? s.solidFactor : Math.min(s.solidFactor, (3.2 * s.solidFactor + 0.2 * (avgT - 3.2)) / avgT);
  const grams = (volumeMm3 / 1000) * s.density * solid;
  // time: plastic actually extruded (solid top/bottom shells + walls + 20 % infill) + per-layer overhead + wall tracing
  const wallArea = x.wallArea ?? 0;
  const aAvg = volumeMm3 / T,
    P = wallArea / T;
  const fs = Math.min(1, 9 / Math.max(layers, 1)),
    w = Math.min(1, aAvg > 0 ? (1.2 * P) / aAvg : 0);
  const plastic = volumeMm3 * (fs + (1 - fs) * (w + (1 - w) * 0.2));
  const sec = 0.0911 * plastic * (0.4 / s.nozzle) ** 1.2 + 7.597 * layers + 0.02675 * (wallArea / layer);
  const minutes = (sec / 60) * s.timeFactor;
  const material = (grams / 1000) * s.filamentPerKg;
  const electricity = (s.powerW / 1000) * (minutes / 60) * s.kwhPrice;
  const wear = (minutes / 60) * s.wearPerHour;
  const cost = material + electricity + wear + s.ringCost + s.extrasCost;
  return { grams, minutes, material, electricity, wear, cost };
}

export function suggestPrice(cost, style, s) {
  const raw = Math.max(cost * (1 + s.margin / 100), s.minPrice[style] || 0);
  const step = s.roundStep || 0.5;
  return Math.ceil(raw / step - 1e-9) * step;
}
