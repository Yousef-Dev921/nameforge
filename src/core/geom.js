// 2D polygon helpers on top of Clipper (integer micron grid) + earcut.
import ClipperLib from 'clipper-lib';
import earcut from 'earcut';

export const S = 1000; // 1 mm = 1000 clipper units
const NZ = ClipperLib.PolyFillType.pftNonZero;
const PT = ClipperLib.PolyType;
const CT = ClipperLib.ClipType;
const ARC = 12; // arc tolerance (units) -> 12 µm chord error on round joins

const P = (x, y) => ({ X: Math.round(x * S), Y: Math.round(y * S) });

export const fromContours = (contours) => contours.map((c) => c.map(([x, y]) => P(x, y)));

function exec(type, a, b) {
  const c = new ClipperLib.Clipper();
  c.AddPaths(a, PT.ptSubject, true);
  if (b && b.length) c.AddPaths(b, PT.ptClip, true);
  const out = new ClipperLib.Paths();
  c.Execute(type, out, NZ, NZ);
  return out;
}
export const union = (a, b) => exec(CT.ctUnion, a, b);
export const diff = (a, b) => exec(CT.ctDifference, a, b);
export const inter = (a, b) => exec(CT.ctIntersection, a, b);
export const unionAll = (...list) => {
  const c = new ClipperLib.Clipper();
  for (const l of list) if (l && l.length) c.AddPaths(l, PT.ptSubject, true);
  const out = new ClipperLib.Paths();
  c.Execute(CT.ctUnion, out, NZ, NZ);
  return out;
};

export function offset(paths, dMm, join = 'round') {
  if (!paths.length) return [];
  const co = new ClipperLib.ClipperOffset(2, ARC);
  co.AddPaths(
    paths,
    join === 'miter' ? ClipperLib.JoinType.jtMiter : ClipperLib.JoinType.jtRound,
    ClipperLib.EndType.etClosedPolygon,
  );
  const out = new ClipperLib.Paths();
  co.Execute(out, dMm * S);
  return out;
}
export const closing = (p, r) => offset(offset(p, r), -r);
export const opening = (p, r) => offset(offset(p, -r), r);

export const area = (paths) => paths.reduce((s, p) => s + ClipperLib.Clipper.Area(p), 0) / (S * S);

export function bounds(paths) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of paths)
    for (const q of p) {
      if (q.X < x0) x0 = q.X;
      if (q.X > x1) x1 = q.X;
      if (q.Y < y0) y0 = q.Y;
      if (q.Y > y1) y1 = q.Y;
    }
  if (x0 === Infinity) return null;
  return {
    x0: x0 / S,
    y0: y0 / S,
    x1: x1 / S,
    y1: y1 / S,
    w: (x1 - x0) / S,
    h: (y1 - y0) / S,
    cx: (x0 + x1) / 2 / S,
    cy: (y0 + y1) / 2 / S,
  };
}

export const translate = (paths, dx, dy) => {
  const ox = Math.round(dx * S),
    oy = Math.round(dy * S);
  return paths.map((p) => p.map((q) => ({ X: q.X + ox, Y: q.Y + oy })));
};

export function circle(cx, cy, r, n) {
  n = n || Math.max(24, Math.ceil(r * 14));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(P(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  return [pts];
}
export const rect = (x0, y0, x1, y1) => [[P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)]];
export function roundRect(x0, y0, x1, y1, r) {
  r = Math.min(r, (x1 - x0) / 2 - 0.01, (y1 - y0) / 2 - 0.01);
  return offset(rect(x0 + r, y0 + r, x1 - r, y1 - r), r);
}

// polygon tree -> [{outer, holes[]}]  (outer CCW, holes CW)
export function rings(paths) {
  if (!paths.length) return [];
  const c = new ClipperLib.Clipper();
  c.AddPaths(paths, PT.ptSubject, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(CT.ctUnion, tree, NZ, NZ);
  const res = [];
  const walk = (node) => {
    for (const ch of node.Childs()) {
      if (!ch.IsHole()) {
        const outer = ch.Contour().slice();
        if (ClipperLib.Clipper.Area(outer) < 0) outer.reverse();
        const holes = ch.Childs().map((h) => {
          const hh = h.Contour().slice();
          if (ClipperLib.Clipper.Area(hh) > 0) hh.reverse();
          return hh;
        });
        res.push({ outer, holes });
        for (const h of ch.Childs()) walk(h); // islands inside holes
      }
    }
  };
  walk(tree);
  return res;
}
export const flatten = (rs) => rs.flatMap((r) => [r.outer, ...r.holes]);
export const outersOnly = (paths) => rings(paths).map((r) => r.outer);

// drop islands < minIsland mm², fill holes < minHole mm²
export function clean(paths, minIsland, minHole) {
  const out = [];
  let removedIslands = 0,
    filledHoles = 0;
  for (const r of rings(paths)) {
    if (Math.abs(ClipperLib.Clipper.Area(r.outer)) / (S * S) < minIsland) {
      removedIslands++;
      continue;
    }
    out.push(r.outer);
    for (const h of r.holes) {
      if (Math.abs(ClipperLib.Clipper.Area(h)) / (S * S) >= minHole) out.push(h);
      else filledHoles++;
    }
  }
  return { paths: out, removedIslands, filledHoles };
}

export function perimeterPoints(ring, spacing) {
  const pts = [];
  let carry = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const dx = (b.X - a.X) / S,
      dy = (b.Y - a.Y) / S;
    const len = Math.hypot(dx, dy);
    let d = carry;
    while (d < len) {
      pts.push([a.X / S + (dx * d) / len, a.Y / S + (dy * d) / len]);
      d += spacing;
    }
    carry = d - len;
  }
  return pts;
}

// triangulate region -> flat [x,y,x,y,...] triangle list (CCW)
export function triangulate(paths) {
  const out = [];
  for (const r of rings(paths)) {
    const flat = [],
      holeIdx = [];
    const push = (ring) => {
      for (const q of ring) flat.push(q.X / S, q.Y / S);
    };
    push(r.outer);
    for (const h of r.holes) {
      holeIdx.push(flat.length / 2);
      push(h);
    }
    const idx = earcut(flat, holeIdx, 2);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i];
      let b = idx[i + 1],
        c = idx[i + 2];
      const ax = flat[a * 2],
        ay = flat[a * 2 + 1],
        bx = flat[b * 2],
        by = flat[b * 2 + 1],
        cx = flat[c * 2],
        cy = flat[c * 2 + 1];
      if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) {
        const t = b;
        b = c;
        c = t;
      }
      out.push(flat[a * 2], flat[a * 2 + 1], flat[b * 2], flat[b * 2 + 1], flat[c * 2], flat[c * 2 + 1]);
    }
  }
  return out;
}

// make polygons strictly simple, drop collinear / duplicate points (kills hair-line slits)
export function sanitize(paths) {
  let p = ClipperLib.Clipper.SimplifyPolygons(paths, NZ);
  p = ClipperLib.Clipper.CleanPolygons(p, 4);
  return p.filter((q) => q.length > 2);
}

// thin out vertex density (distance in µm) - keeps offsets fast and STL small
export const simplify = (paths, dist = 25) =>
  ClipperLib.Clipper.CleanPolygons(ClipperLib.Clipper.SimplifyPolygons(paths, NZ), dist).filter(
    (q) => q.length > 2,
  );

// Join separate pieces (letters, dots, key-ring) into ONE solid with round-ended bars, nearest neighbours first
// (minimum spanning tree over closest vertex pairs).
export function connect(paths, width = 1.6) {
  const comps = rings(paths).map((r) => r.outer);
  if (comps.length < 2) return paths;
  const samp = comps.map((c) => {
    const st = Math.max(1, Math.floor(c.length / 160));
    return c.filter((_, i) => i % st === 0);
  });
  const inTree = new Set([0]);
  const bars = [];
  while (inTree.size < comps.length) {
    let best = null;
    for (const i of inTree)
      for (let j = 0; j < comps.length; j++) {
        if (inTree.has(j)) continue;
        for (const a of samp[i])
          for (const b of samp[j]) {
            const d = (a.X - b.X) ** 2 + (a.Y - b.Y) ** 2;
            if (!best || d < best.d) best = { d, a, b, j };
          }
      }
    inTree.add(best.j);
    const co = new ClipperLib.ClipperOffset(2, ARC);
    co.AddPath([best.a, best.b], ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound);
    const out = new ClipperLib.Paths();
    co.Execute(out, (width / 2) * S);
    bars.push(out);
  }
  return unionAll(paths, ...bars);
}

export const rot90 = (paths) => paths.map((p) => p.map((q) => ({ X: -q.Y, Y: q.X }))); // 90° counter-clockwise
export const scaleY = (paths, f) => paths.map((p) => p.map((q) => ({ X: q.X, Y: Math.round(q.Y * f) })));
export const polygon = (pts) => [pts.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }))];

/** Total outline length (mm) of all rings, holes included. */
export function perimeter(paths) {
  let len = 0;
  for (const p of paths)
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length];
      len += Math.hypot(b.X - a.X, b.Y - a.Y);
    }
  return len / S;
}
