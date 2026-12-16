// Luggage / bag tag: rounded plate, strap slot on the left, one or two lines of text.
import * as G from '../geom.js';
import { buildText } from '../text.js';
import { PRODUCTS } from '../products.js';
import { nozzleByD } from '../printers.js';
import { finish, snapTo } from './common.js';

export function buildBagTag({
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
  const sz = PRODUCTS.bagtag.sizes[sizeKey] || PRODUCTS.bagtag.sizes.M;
  const nozzle = nozzleByD(settings.nozzle),
    layer = nozzle.layer;
  const snap = snapTo(layer);
  const engraved = style === 'tagEngraved';
  const textH = snap(params.textH, layer * 2);
  const baseT = engraved
    ? Math.max(snap(params.baseT + 0.6, layer * 4), snap(textH + 1.6))
    : snap(params.baseT, layer * 4);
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
    minLetter: 6,
    lineRatio: 0.5,
  });
  if (!T) return null;
  if (T.empty) return T;
  info.push(...T.info);
  if (T.dropped.length) warnings.push({ k: 'dropped', chars: T.dropped.join(' ') });
  if (T.stillThin) warnings.push({ k: 'thin', mm: T.minF });
  if (T.letterH < 5) warnings.push({ k: 'small', mm: +T.letterH.toFixed(1) });
  let txt = T.txt;
  const ink = T.ink;

  const wall = 4.5,
    padX = 6,
    padY = 5.5;
  const { slotW, slotLen } = params;
  const x0 = ink.x0 - padX - slotW - 2 * wall,
    x1 = ink.x1 + padX;
  const bh = Math.max(ink.h + 2 * padY, slotLen + 2 * wall, 22);
  const body = G.roundRect(x0, -bh / 2, Math.max(x1, x0 + 40), bh / 2, params.corner);
  const slotCx = x0 + wall + slotW / 2;
  const slot = G.roundRect(
    slotCx - slotW / 2,
    -slotLen / 2,
    slotCx + slotW / 2,
    slotLen / 2,
    slotW / 2 - 0.01,
  );
  let R = G.diff(body, slot);
  const collar = G.inter(G.diff(G.offset(slot, 1.6), slot), R);
  let ring = [];
  if (params.decor && !engraved) ring = G.diff(G.offset(body, -1.0), G.offset(body, -2.2));
  if (ring.length) ring = G.diff(ring, G.offset(slot, 3.4));

  const rb = G.bounds(R);
  const mv = (p) => G.translate(p, -rb.cx, -rb.cy);
  R = mv(R);
  txt = mv(txt);
  const slotT = mv(slot),
    collarT = mv(collar);
  ring = ring.length ? mv(ring) : ring;

  const slabs = [];
  if (engraved) {
    slabs.push(
      { z0: 0, z1: baseT - textH, region: R },
      { z0: baseT - textH, z1: baseT, region: G.diff(R, txt) },
    );
  } else {
    const up = G.unionAll(txt, collarT);
    slabs.push({ z0: 0, z1: baseT, region: R });
    const rh = snap(0.6, layer * 2);
    if (ring.length && rh < textH)
      slabs.push(
        { z0: baseT, z1: baseT + rh, region: G.unionAll(up, ring) },
        { z0: baseT + rh, z1: baseT + textH, region: up },
      );
    else slabs.push({ z0: baseT, z1: baseT + textH, region: G.unionAll(up, ring) });
  }
  return finish({
    style,
    slabs,
    base: R,
    hole: slotT,
    minHoleWall: 3,
    settings,
    warnings,
    info,
    meta: { letterH: +T.letterH.toFixed(1), baseT, textH, inkH: ink.h, inkW: ink.w },
  });
}
