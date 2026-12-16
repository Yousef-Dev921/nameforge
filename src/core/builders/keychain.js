// Keychain: four single-colour designs, flat on the bed, no supports.
import * as G from '../geom.js';
import { buildText } from '../text.js';
import { PRODUCTS } from '../products.js';
import { nozzleByD } from '../printers.js';
import { finish, snapTo } from './common.js';

const MIN_HOLE_WALL = 2.4;

export function buildKeychain({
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
  const sz = PRODUCTS.keychain.sizes[sizeKey] || PRODUCTS.keychain.sizes.M;
  const nozzle = nozzleByD(settings.nozzle),
    layer = nozzle.layer;
  const snap = snapTo(layer);
  const baseT = snap(params.baseT, layer * 3),
    textH = snap(params.textH, layer * 2);
  const warnings = [],
    info = [];
  const linked = style === 'linked';

  const T = buildText({
    shaper,
    fontEntry,
    text,
    text2,
    symbol,
    stripMarks,
    autoThicken,
    nozzle: nozzle.d,
    box: { maxW: sz.maxW, maxH: sz.maxH * (linked ? 1.2 : 1) },
    rot: style === 'crazy' ? (-6 * Math.PI) / 180 : 0,
    thinFactor: linked ? 1.1 : 0.9,
  });
  if (!T) return null;
  if (T.empty) return T;
  info.push(...T.info);
  if (T.dropped.length) warnings.push({ k: 'dropped', chars: T.dropped.join(' ') });
  if (T.stillThin) warnings.push({ k: 'thin', mm: linked ? 0.9 : T.minF });
  if (T.letterH < 5.5) warnings.push({ k: 'small', mm: +T.letterH.toFixed(1) });
  let txt = T.txt;
  const ink = T.ink;

  const holeR = params.holeD / 2,
    tabR = holeR + params.holeWall;
  let body,
    ring = [],
    dots = [];
  if (style === 'formal') {
    const pad = 4.6,
      bw = Math.max(ink.w + pad * 2, 38),
      bh = Math.max(ink.h + pad * 2, 17); // 38 + tab ~ 45 mm
    body = G.roundRect(-bw / 2, -bh / 2, bw / 2, bh / 2, 3);
    if (params.decor) ring = G.diff(G.offset(body, -1.0), G.offset(body, -2.2));
  } else if (style === 'artistic') {
    const bar = G.rect(ink.x0, -2.5, ink.x1, 2.5);
    let s0 = G.unionAll(G.offset(txt, 3.2), G.offset(bar, 3.2));
    s0 = G.outersOnly(G.closing(s0, 2.0));
    body = G.outersOnly(G.opening(s0, 1.2));
    if (params.decor) ring = G.diff(G.offset(body, -0.8), G.offset(body, -2.0)); // 1.2 mm = 3 nozzle lines
  } else if (linked) {
    body = txt; // the name itself is the body; the ring is joined to it below
  } else {
    const pad = 4.0,
      bump = 2.6,
      bw = Math.max(ink.w + pad * 2, 32),
      bh = Math.max(ink.h + pad * 2, 18);
    const base = G.roundRect(-bw / 2, -bh / 2, bw / 2, bh / 2, 4);
    const edge = G.rings(base)[0].outer;
    body = G.unionAll(base, ...G.perimeterPoints(edge, 4.4).map(([x, y]) => G.circle(x, y, bump, 28)));
    if (params.decor) {
      const inner = G.rings(G.offset(base, -2.0))[0];
      if (inner)
        dots = G.unionAll(...G.perimeterPoints(inner.outer, 4.4).map(([x, y]) => G.circle(x, y, 0.8, 20)));
    }
  }
  const bb = G.bounds(body);
  const tabCx = bb.x0 - tabR + (linked ? -1.5 : 3.0),
    tabCy = bb.cy;
  let R = G.closing(G.union(body, G.circle(tabCx, tabCy, tabR, 64)), linked ? 0.3 : 2.0); // rounded tab-to-body transition
  R = G.opening(R, linked ? 0.25 : 0.7); // shave hair-thin spurs
  if (linked) {
    const before = G.rings(R).length;
    R = G.connect(R, 1.6);
    if (before > 1) info.push({ k: 'joined', n: before });
  }
  const hole = G.circle(tabCx, tabCy, holeR, 64);
  if (ring.length) ring = G.diff(ring, G.circle(tabCx, tabCy, holeR + 2.8, 64)); // keep the contour line clear of the collar
  if (dots.length) dots = G.diff(dots, G.circle(tabCx, tabCy, holeR + 3.6, 64));
  const collar = G.inter(G.diff(G.circle(tabCx, tabCy, holeR + 1.6, 64), hole), R);
  R = G.diff(R, hole);
  const rb = G.bounds(R);
  const mv = (p) => G.translate(p, -rb.cx, -rb.cy);
  R = mv(R);
  txt = mv(txt);
  const collarT = mv(collar);
  ring = ring.length ? mv(ring) : ring;
  dots = dots.length ? mv(dots) : dots;
  const holeT = mv(hole);

  const slabs = [];
  const up = G.diff(G.unionAll(txt, collarT), holeT);
  if (linked) {
    slabs.push({ z0: 0, z1: baseT, region: R });
    // upper tier: stepped, inset edge (a two-level bevel); decor off -> plain single height
    slabs.push({
      z0: baseT,
      z1: baseT + textH,
      region: params.decor ? G.diff(G.unionAll(G.offset(R, -0.6), collarT), holeT) : R,
    });
  } else if (style === 'crazy') {
    const dd = snap(0.6, layer * 2);
    if (dots.length)
      slabs.push(
        { z0: 0, z1: baseT - dd, region: R },
        { z0: baseT - dd, z1: baseT, region: G.diff(R, dots) },
      );
    else slabs.push({ z0: 0, z1: baseT, region: R });
    slabs.push({ z0: baseT, z1: baseT + textH, region: up });
  } else {
    slabs.push({ z0: 0, z1: baseT, region: R });
    const rh = snap(0.6, layer * 2);
    if (ring.length && rh < textH) {
      slabs.push(
        { z0: baseT, z1: baseT + rh, region: G.unionAll(up, ring) },
        { z0: baseT + rh, z1: baseT + textH, region: up },
      );
    } else slabs.push({ z0: baseT, z1: baseT + textH, region: G.unionAll(up, ring) });
  }
  return finish({
    style,
    slabs,
    base: R,
    hole: holeT,
    minHoleWall: MIN_HOLE_WALL,
    settings,
    warnings,
    info,
    meta: {
      letterH: +T.letterH.toFixed(1),
      baseT,
      textH,
      inkH: ink.h,
      inkW: ink.w,
      holeWall: params.holeWall,
    },
  });
}
