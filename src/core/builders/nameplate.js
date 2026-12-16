// Desk nameplate: a solid wedge that stands on its own. The face is designed flat (u,v), then the
// plan view is squashed by cos(angle) and every level above the bed is sheared up by tan(angle),
// so the sloped face keeps its true proportions and nothing overhangs.
import * as G from '../geom.js';
import { buildText } from '../text.js';
import { PRODUCTS } from '../products.js';
import { nozzleByD } from '../printers.js';
import { finish, snapTo } from './common.js';

export function buildNameplate({
  shaper,
  fontEntry,
  text,
  text2,
  style,
  sizeKey,
  symbol,
  settings,
  params,
  stripMarks,
  autoThicken,
}) {
  const sz = PRODUCTS.nameplate.sizes[sizeKey] || PRODUCTS.nameplate.sizes.M;
  const nozzle = nozzleByD(settings.nozzle),
    layer = nozzle.layer;
  const snap = snapTo(layer);
  const engraved = style === 'wedgeEngraved';
  const textH = snap(params.textH, layer * 2);
  const baseT = engraved
    ? Math.max(snap(params.baseT, layer * 3), snap(textH + 1.2))
    : snap(params.baseT, layer * 3);
  const warnings = [],
    info = [];

  const T = buildText({
    shaper,
    fontEntry,
    text,
    text2,
    symbol,
    stripMarks,
    autoThicken,
    nozzle: nozzle.d,
    box: sz,
    minLetter: 7,
    lineRatio: 0.5,
  });
  if (!T) return null;
  if (T.empty) return T;
  info.push(...T.info);
  if (T.dropped.length) warnings.push({ k: 'dropped', chars: T.dropped.join(' ') });
  if (T.stillThin) warnings.push({ k: 'thin', mm: T.minF });
  if (T.letterH < 6) warnings.push({ k: 'small', mm: +T.letterH.toFixed(1) });
  const ink = T.ink;

  const pad = 5.5;
  const fw = Math.max(ink.w + pad * 2, 46),
    fh = ink.h + pad * 2;
  let face = G.roundRect(-fw / 2, -fh / 2, fw / 2, fh / 2, params.corner);
  let ring = params.decor && !engraved ? G.diff(G.offset(face, -1.0), G.offset(face, -2.2)) : [];
  let txt = T.txt;

  const ang = (params.angle * Math.PI) / 180,
    ca = Math.cos(ang),
    k = Math.tan(ang);
  const sq = (p) => G.scaleY(p, ca);
  face = sq(face);
  txt = sq(txt);
  ring = ring.length ? sq(ring) : ring;
  const fb = G.bounds(face);
  const mv = (p) => G.translate(p, -fb.cx, -fb.y0); // centred in x, front edge on y = 0
  face = mv(face);
  txt = mv(txt);
  ring = ring.length ? mv(ring) : ring;

  const slabs = [];
  if (engraved) {
    slabs.push(
      { z0: 0, z1: baseT - textH, region: face },
      { z0: baseT - textH, z1: baseT, region: G.diff(face, txt) },
    );
  } else {
    slabs.push(
      { z0: 0, z1: baseT, region: face },
      { z0: baseT, z1: baseT + textH, region: G.unionAll(txt, ring) },
    );
  }
  return finish({
    style,
    slabs,
    base: face,
    hole: null,
    settings,
    warnings,
    info,
    meshOpts: { slope: { k, y0: 0 } },
    meta: { letterH: +T.letterH.toFixed(1), baseT, textH, inkH: ink.h, inkW: ink.w, angle: params.angle },
  });
}
