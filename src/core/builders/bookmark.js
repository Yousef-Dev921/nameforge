// Bookmark: long thin strip, name set along its length, tassel hole at the top.
import * as G from '../geom.js';
import { buildText } from '../text.js';
import { PRODUCTS } from '../products.js';
import { nozzleByD } from '../printers.js';
import { finish, snapTo } from './common.js';

export function buildBookmark({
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
  const sz = PRODUCTS.bookmark.sizes[sizeKey] || PRODUCTS.bookmark.sizes.M;
  const nozzle = nozzleByD(settings.nozzle),
    layer = nozzle.layer;
  const snap = snapTo(layer);
  const baseT = snap(params.baseT, layer * 4),
    textH = snap(params.textH, layer * 2);
  const { length: Lg, width: W, holeD } = params;
  const ribbon = style === 'markRibbon';
  const warnings = [],
    info = [];

  const holeR = holeD / 2;
  const topZone = holeD > 0 ? 9 + holeR + 5 : 8; // space taken by the tassel hole
  const botZone = ribbon ? 16 : 8; // space taken by the swallow tail
  const maxLen = Math.min(sz.maxW, Lg - topZone - botZone);
  const maxThick = Math.min(sz.maxH, W - 14);
  const T = buildText({
    shaper,
    fontEntry,
    text,
    text2,
    symbol,
    stripMarks,
    autoThicken,
    nozzle: nozzle.d,
    box: { maxW: maxLen, maxH: maxThick },
    minLetter: 6,
    lineRatio: 0.55,
    grow: 1,
  });
  if (!T) return null;
  if (T.empty) return T;
  info.push(...T.info);
  if (T.dropped.length) warnings.push({ k: 'dropped', chars: T.dropped.join(' ') });
  if (T.stillThin) warnings.push({ k: 'thin', mm: T.minF });
  if (T.letterH < 5) warnings.push({ k: 'small', mm: +T.letterH.toFixed(1) });
  // text runs along the strip, reading bottom -> top
  const areaMid = (-Lg / 2 + botZone + (Lg / 2 - topZone)) / 2;
  const txt = G.translate(G.rot90(T.txt), 0, areaMid);

  let body = G.roundRect(-W / 2, -Lg / 2, W / 2, Lg / 2, 4);
  if (ribbon)
    body = G.opening(
      G.diff(
        body,
        G.polygon([
          [-W / 2 - 1, -Lg / 2 - 1],
          [W / 2 + 1, -Lg / 2 - 1],
          [0, -Lg / 2 + 10],
        ]),
      ),
      0.5,
    );
  const hy = Lg / 2 - 9;
  const hole = holeD > 0 ? G.circle(0, hy, holeR, 48) : [];
  const R = hole.length ? G.diff(body, hole) : body;
  const collar = hole.length ? G.inter(G.diff(G.circle(0, hy, holeR + 1.6, 48), hole), R) : [];
  let ring = [];
  if (params.decor) {
    ring = G.diff(G.offset(body, -1.4), G.offset(body, -2.6));
    if (hole.length) ring = G.diff(ring, G.circle(0, hy, holeR + 3.4, 48));
  }
  const up = G.unionAll(txt, collar, ring);
  const slabs = [
    { z0: 0, z1: baseT, region: R },
    { z0: baseT, z1: baseT + textH, region: up },
  ];
  return finish({
    style,
    slabs,
    base: R,
    hole: hole.length ? hole : null,
    minHoleWall: 3,
    settings,
    warnings,
    info,
    meta: { letterH: +T.letterH.toFixed(1), baseT, textH, inkH: T.ink.w, inkW: T.ink.h },
  });
}
