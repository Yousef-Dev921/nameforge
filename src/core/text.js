// Text -> clean, printable polygons (millimetres, Clipper integer grid, centred on the origin).
// Shared by every product: shaping, fitting into a box, optional 2nd line / auto line split,
// stroke thickening, speck removal and an optional trailing symbol.
import * as G from './geom.js';
import { makeSymbol } from './symbols.js';

const inkBox = (cs) => {
  let a = Infinity,
    b = -Infinity,
    c = Infinity,
    d = -Infinity;
  for (const k of cs)
    for (const [x, y] of k) {
      if (x < a) a = x;
      if (x > b) b = x;
      if (y < c) c = y;
      if (y > d) d = y;
    }
  return { x0: a, x1: b, y0: c, y1: d, w: b - a, h: d - c };
};

/**
 * @param {object} o
 * @param {object} o.shaper      createShaper() instance
 * @param {object} o.fontEntry   { id, bytes }
 * @param {string} o.text        first / only line
 * @param {string} [o.text2]     optional explicit second line (smaller)
 * @param {{maxW:number,maxH:number}} o.box   ink box the first line must fit
 * @param {string} [o.symbol]    symbol id appended after the text ('none' for no symbol)
 * @param {number} o.nozzle      nozzle diameter (mm)
 * @param {boolean} [o.stripMarks] drop harakat/tatweel
 * @param {boolean} [o.autoThicken]
 * @param {number} [o.rot]       rotation in radians
 * @param {number} [o.tracking]  extra Latin tracking in em
 * @param {number} [o.thinFactor] stroke test radius = nozzle * thinFactor (default 0.9)
 * @param {number} [o.minLetter] smallest comfortable letter height (default 6.5)
 * @param {number} [o.lineRatio] explicit 2nd line height relative to the first (default 0.55)
 * @param {boolean} [o.allowSplit] break long phrases on a word gap (default true)
 * @param {number} [o.grow]      how much longer than the box a long phrase may get (default 1.3)
 */
export function buildText(o) {
  const { shaper, fontEntry, text, text2 = '', box, nozzle } = o;
  const symbol = o.symbol || 'none';
  const stripMarks = o.stripMarks !== false;
  const tracking = o.tracking || 0;
  const rot = o.rot || 0;
  const minLetter = o.minLetter ?? 6.5;
  const grow = o.grow ?? 1.3;
  const info = [];
  const lopts = { stripMarks, tracking };

  const L = shaper.layout(text, fontEntry, lopts);
  const dropped = new Set(L.dropped || []);
  if (!L.contours.length) {
    if (dropped.size) return { empty: true, warnings: [{ k: 'dropped', chars: [...dropped].join(' ') }] };
    return null;
  }

  const symSize = symbol !== 'none' ? Math.min(box.maxH * 0.9, o.symMax ?? 9) : 0;
  const symGap = symSize ? 2.4 : 0;
  const availW = box.maxW - (symSize ? symSize + symGap : 0);
  const tiltFactor = rot ? 1.12 : 1;
  const fitScale = (b, maxH, minL, lineH) => {
    const scW = Math.max(availW / b.w, Math.min(minL / lineH, (availW * grow) / b.w));
    return Math.min(scW, maxH / b.h) / tiltFactor;
  };

  let srcContours = L.contours,
    lines = 1,
    sc,
    block;
  let lineHeights = null; // set for explicit two-line mode (already in mm)

  if (text2.trim()) {
    // explicit second line: each line fitted on its own, stacked and centred
    const L2 = shaper.layout(text2, fontEntry, lopts);
    (L2.dropped || []).forEach((d) => dropped.add(d));
    if (L2.contours.length) {
      const ratio = o.lineRatio ?? 0.55;
      const A = inkBox(L.contours),
        B = inkBox(L2.contours);
      const sA = Math.min(availW / A.w, box.maxH / A.h) / tiltFactor;
      const sB = Math.min(availW / B.w, (box.maxH * ratio) / B.h, sA * 0.9) / tiltFactor;
      const gap = Math.max(1.4, B.h * sB * 0.35);
      const place = (cs, bx, s, dy) =>
        cs.map((c) => c.map(([x, y]) => [(x - (bx.x0 + bx.x1) / 2) * s, (y - bx.y0) * s + dy]));
      srcContours = [...place(L.contours, A, sA, B.h * sB + gap), ...place(L2.contours, B, sB, 0)];
      block = inkBox(srcContours);
      sc = 1;
      lines = 2;
      lineHeights = [A.h * sA, B.h * sB];
    }
  }
  if (!block) {
    block = inkBox(L.contours);
    sc = fitScale(block, box.maxH, minLetter, block.h);
    const words = L.text.split(' ');
    if (o.allowSplit !== false && sc * block.h < minLetter && words.length > 1) {
      // break at the word gap that balances the two lines
      let best = null;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' '),
          b = words.slice(i).join(' ');
        const wa = shaper.layout(a, fontEntry, lopts),
          wb = shaper.layout(b, fontEntry, lopts);
        const m = Math.max(wa.width, wb.width);
        if (!best || m < best.m) best = { m, wa, wb };
      }
      const A = inkBox(best.wa.contours),
        B = inkBox(best.wb.contours),
        gap = best.wa.upem * 0.2;
      const place = (cs, bx, dy) =>
        cs.map((c) => c.map(([x, y]) => [x - (bx.x0 + bx.x1) / 2, y - bx.y0 + dy]));
      const lineH = Math.max(A.h, B.h);
      const two = [...place(best.wa.contours, A, B.h + gap), ...place(best.wb.contours, B, 0)];
      const tbox = inkBox(two);
      const sc2 = fitScale(tbox, box.maxH * 1.75, minLetter, lineH);
      if (sc2 * lineH > sc * block.h * 1.15) {
        srcContours = two;
        block = tbox;
        sc = sc2;
        lines = 2;
        info.push({ k: 'lineSplit' });
      }
    }
  }

  const cxm = (block.x0 + block.x1) / 2,
    cym = (block.y0 + block.y1) / 2;
  const cos = Math.cos(rot),
    sin = Math.sin(rot);
  const contours = srcContours.map((c) =>
    c.map(([x, y]) => {
      const a = (x - cxm) * sc,
        b = (y - cym) * sc;
      return [a * cos - b * sin, a * sin + b * cos];
    }),
  );
  let txt = G.simplify(G.union(G.fromContours(contours)), 20);
  txt = G.closing(txt, o.closeR ?? 0.2); // merge letters that nearly touch, round pin-holes

  const thinR = nozzle * (o.thinFactor ?? 0.9);
  const thinCount = (p) =>
    G.rings(G.diff(p, G.opening(p, thinR))).filter((r) => Math.abs(G.area([r.outer])) > 0.35).length;
  let thick = 0;
  if (o.autoThicken !== false)
    for (let i = 0; i < 3 && thinCount(txt); i++) {
      txt = G.offset(txt, 0.08);
      thick += 0.08;
    }
  if (thick) info.push({ k: 'thicken', mm: +thick.toFixed(2) });
  const stillThin = thinCount(txt) > 0;
  const cl = G.clean(txt, 0.8, 0.5);
  txt = cl.paths;
  if (cl.removedIslands) info.push({ k: 'specks', n: cl.removedIslands });
  if (cl.filledHoles) info.push({ k: 'pinholes', n: cl.filledHoles });

  let tb = G.bounds(txt);
  const textOnlyH = tb.h;
  if (symSize) {
    txt = G.union(txt, makeSymbol(symbol, symSize, tb.x1 + symGap + symSize / 2, tb.cy));
    tb = G.bounds(txt);
  }
  txt = G.translate(txt, -tb.cx, -tb.cy);

  let letterH;
  if (lineHeights) letterH = Math.min(...lineHeights);
  else letterH = lines === 2 ? (textOnlyH - 1.6) / 2 : textOnlyH;
  return {
    txt,
    ink: G.bounds(txt),
    letterH,
    lines,
    info,
    stillThin,
    dropped: [...dropped],
    minF: nozzle * 2,
    thinMinW: thinR * 2,
  };
}
