// Pieces every product builder needs.
import * as G from '../geom.js';
import { buildMesh } from '../mesh.js';
import { printerFor, nozzleByD } from '../printers.js';
import { estimate, suggestPrice } from '../estimate.js';

export const layerOf = (settings) => nozzleByD(settings.nozzle).layer;
export const snapTo =
  (layer) =>
  (v, min = layer) =>
    Math.max(min, Math.round(v / layer) * layer);

/** Assemble the final result: mesh, checks, estimate. */
export function finish({
  style,
  slabs,
  base,
  hole,
  minHoleWall = 0,
  settings,
  warnings,
  info,
  meta,
  meshOpts,
}) {
  const mesh = buildMesh(slabs, meshOpts);
  const layer = layerOf(settings);
  const b = G.bounds(base);
  const printer = printerFor(settings);
  const zmax = mesh.zmax;
  if (b.w > printer.bed[0] - 10 || b.h > printer.bed[1] - 10 || zmax > printer.bed[2])
    warnings.push({ k: 'bed', printer: printer.name });
  if (hole && minHoleWall > 0) {
    const weak = G.diff(G.offset(hole, minHoleWall), G.unionAll(base, hole));
    if (G.area(weak) > 0.02) warnings.push({ k: 'holeWall', mm: minHoleWall });
  }
  const layers = Math.round(zmax / layer);
  // vertical wall area (mm²): what the slicer has to trace with perimeters; drives print time
  const wallArea = slabs.reduce((a, sl) => a + G.perimeter(sl.region) * (sl.z1 - sl.z0), 0);
  const est = estimate(mesh.volume, layers, G.area(base), settings, { wallArea, layer });
  return {
    style,
    slabs,
    mesh,
    warnings,
    info,
    meta: {
      w: b.w,
      h: b.h,
      thickness: zmax,
      layers,
      layer,
      volume: mesh.volume,
      footprint: G.area(base),
      wallArea,
      ...meta,
    },
    est: { ...est, price: suggestPrice(est.cost, style, settings) },
  };
}

export const emptyResult = (r) => (r && r.empty ? r : null);
