// Printer profiles. Build volumes are the manufacturers' published numbers.
// minFeature = 2 extrusion lines of the nozzle (thinnest thing that prints as a real wall).
export const PRINTERS = [
  {
    id: 'a1mini',
    name: 'Bambu Lab A1 mini',
    bed: [180, 180, 180],
    note: 'Default target. 180 mm cube, 0.4 mm nozzle, PEI plate.',
  },
  { id: 'a1', name: 'Bambu Lab A1', bed: [256, 256, 256] },
  { id: 'p1s', name: 'Bambu Lab P1S / P1P', bed: [256, 256, 256] },
  { id: 'x1c', name: 'Bambu Lab X1 Carbon / X1E', bed: [256, 256, 256] },
  { id: 'h2d', name: 'Bambu Lab H2D', bed: [325, 320, 325] },
  { id: 'mk4', name: 'Prusa MK4 / MK3S+', bed: [250, 210, 220] },
  { id: 'mini', name: 'Prusa MINI+', bed: [180, 180, 180] },
  { id: 'ender3', name: 'Creality Ender-3 / K1 / CR-10 class', bed: [220, 220, 250] },
  {
    id: 'custom',
    name: 'Custom plate size',
    bed: [180, 180, 180],
    note: 'Enter your own plate size in Settings.',
  },
  {
    id: 'generic',
    name: 'Generic FDM (any slicer)',
    bed: [180, 180, 180],
    note: 'Safe for nearly any printer: stays inside 180 mm.',
  },
];
export const NOZZLES = [
  { d: 0.2, layer: 0.1, name: '0.2 mm (fine, slow)' },
  { d: 0.4, layer: 0.2, name: '0.4 mm (standard)' },
  { d: 0.6, layer: 0.3, name: '0.6 mm (fast, coarser)' },
];
export const printerById = (id, customBed) => {
  const p = PRINTERS.find((x) => x.id === id) || PRINTERS[0];
  return p.id === 'custom' && Array.isArray(customBed)
    ? { ...p, bed: customBed.map((n) => Math.max(20, Number(n) || 180)) }
    : p;
};
/** Printer for a settings object (honours the custom plate size). */
export const printerFor = (settings) => printerById(settings.printer, settings.customBed);
export const nozzleByD = (d) => NOZZLES.find((n) => n.d === d) || NOZZLES[1];
