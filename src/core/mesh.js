// Layer-cake extrusion: slabs [{z0,z1,region}] -> closed triangle mesh (Float32Array, 9 floats / triangle).
import { S, rings, diff, triangulate, sanitize } from './geom.js';

// opts.slope = { k, y0 }: every level except the bottom (level 0) is lifted by k * (y - y0).
// Used for wedge-shaped products: the sloped faces stay planar, the underside stays flat on the bed.
export function buildMesh(slabs, opts = {}) {
  const sl = opts.slope;
  const off = (level, y) => (sl && level > 0 ? sl.k * (y - sl.y0) : 0);
  slabs = slabs.map((s) => ({ ...s, region: sanitize(s.region) }));
  const tris = [];
  const addTri = (a, b, c) => tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const cap = (region, z, up, level) => {
    const t = triangulate(region);
    for (let i = 0; i < t.length; i += 6) {
      const a = [t[i], t[i + 1], z + off(level, t[i + 1])],
        b = [t[i + 2], t[i + 3], z + off(level, t[i + 3])],
        c = [t[i + 4], t[i + 5], z + off(level, t[i + 5])];
      if (up) addTri(a, b, c);
      else addTri(a, c, b);
    }
  };
  const walls = (region, z0, z1, k) => {
    for (const r of rings(region))
      for (const ring of [r.outer, ...r.holes]) {
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i],
            q = ring[(i + 1) % ring.length];
          const ax = p.X / S,
            ay = p.Y / S,
            bx = q.X / S,
            by = q.Y / S;
          if (ax === bx && ay === by) continue;
          const za0 = z0 + off(k, ay),
            zb0 = z0 + off(k, by),
            za1 = z1 + off(k + 1, ay),
            zb1 = z1 + off(k + 1, by);
          addTri([ax, ay, za0], [bx, by, zb0], [bx, by, zb1]);
          addTri([ax, ay, za0], [bx, by, zb1], [ax, ay, za1]);
        }
      }
  };
  const n = slabs.length;
  cap(slabs[0].region, slabs[0].z0, false, 0);
  for (let k = 0; k < n; k++) {
    const s = slabs[k];
    walls(s.region, s.z0, s.z1, k);
    if (k < n - 1) {
      const nx = slabs[k + 1].region;
      cap(diff(s.region, nx), s.z1, true, k + 1);
      cap(diff(nx, s.region), s.z1, false, k + 1);
    } else cap(s.region, s.z1, true, k + 1);
  }
  const arr = repairTJunctions(new Float32Array(tris));
  let zmax = 0;
  for (let i = 2; i < arr.length; i += 3) if (arr[i] > zmax) zmax = arr[i];
  return { tris: arr, volume: volumeOf(arr), zmax };
}

export function volumeOf(t) {
  let v = 0;
  for (let i = 0; i < t.length; i += 9) {
    v +=
      (t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) -
        t[i + 1] * (t[i + 3] * t[i + 8] - t[i + 5] * t[i + 6]) +
        t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6])) /
      6;
  }
  return v;
}

// Topology check on quantised vertices: counts edges not shared by exactly two opposite-facing triangles.
export function checkManifold(t) {
  const key = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;
  const edges = new Map();
  let open = 0;
  const add = (a, b) => {
    const k = a + '|' + b,
      r = b + '|' + a;
    if (edges.get(r)) {
      edges.set(r, edges.get(r) - 1);
      if (!edges.get(r)) edges.delete(r);
    } else edges.set(k, (edges.get(k) || 0) + 1);
  };
  for (let i = 0; i < t.length; i += 9) {
    const a = key(t[i], t[i + 1], t[i + 2]),
      b = key(t[i + 3], t[i + 4], t[i + 5]),
      c = key(t[i + 6], t[i + 7], t[i + 8]);
    if (a === b || b === c || a === c) continue;
    add(a, b);
    add(b, c);
    add(c, a);
  }
  for (const v of edges.values()) open += v;
  return { openEdges: open, triangles: t.length / 9 };
}

// Clipper splits shared edges at slightly different places on the two sides of a face, which leaves
// T-junctions (a vertex sitting on the middle of a neighbour's edge). Split the long side so every edge
// is shared by exactly two triangles -> watertight STL for every slicer.
export function repairTJunctions(t) {
  const Q = 1000;
  const q = (v) => Math.round(v * Q);
  for (let pass = 0; pass < 6; pass++) {
    const n = t.length / 9;
    const vk = (i) => `${q(t[i])},${q(t[i + 1])},${q(t[i + 2])}`;
    const cnt = new Map();
    const bump = (a, b, d) => {
      const k = a + '|' + b;
      cnt.set(k, (cnt.get(k) || 0) + d);
    };
    for (let f = 0; f < n; f++) {
      const k = [vk(f * 9), vk(f * 9 + 3), vk(f * 9 + 6)];
      for (let e = 0; e < 3; e++) bump(k[e], k[(e + 1) % 3], 1);
    }
    const open = (a, b) => (cnt.get(a + '|' + b) || 0) > (cnt.get(b + '|' + a) || 0);
    // grid of all vertices
    const grid = new Map();
    const C = 2 * Q;
    const verts = new Map();
    for (let f = 0; f < n; f++)
      for (let e = 0; e < 3; e++) {
        const i = f * 9 + e * 3;
        const key = vk(i);
        if (!verts.has(key)) {
          const v = [q(t[i]), q(t[i + 1]), q(t[i + 2])];
          verts.set(key, v);
          const g = `${Math.floor(v[0] / C)},${Math.floor(v[1] / C)}`;
          (grid.get(g) || grid.set(g, []).get(g)).push(v);
        }
      }
    const out = [];
    let changed = false;
    for (let f = 0; f < n; f++) {
      const P = [0, 1, 2].map((e) => [t[f * 9 + e * 3], t[f * 9 + e * 3 + 1], t[f * 9 + e * 3 + 2]]);
      const K = [vk(f * 9), vk(f * 9 + 3), vk(f * 9 + 6)];
      // collect split points along each open edge
      const splits = [[], [], []];
      for (let e = 0; e < 3; e++) {
        const a = K[e],
          b = K[(e + 1) % 3];
        if (a === b || !open(a, b)) continue;
        const A = verts.get(a),
          B = verts.get(b);
        const dx = B[0] - A[0],
          dy = B[1] - A[1],
          dz = B[2] - A[2],
          L2 = dx * dx + dy * dy + dz * dz;
        const x0 = Math.floor((Math.min(A[0], B[0]) - 3) / C),
          x1 = Math.floor((Math.max(A[0], B[0]) + 3) / C),
          y0 = Math.floor((Math.min(A[1], B[1]) - 3) / C),
          y1 = Math.floor((Math.max(A[1], B[1]) + 3) / C);
        for (let gx = x0; gx <= x1; gx++)
          for (let gy = y0; gy <= y1; gy++)
            for (const v of grid.get(`${gx},${gy}`) || []) {
              const tt = ((v[0] - A[0]) * dx + (v[1] - A[1]) * dy + (v[2] - A[2]) * dz) / L2;
              if (tt <= 0.0005 || tt >= 0.9995) continue;
              const ex = A[0] + dx * tt - v[0],
                ey = A[1] + dy * tt - v[1],
                ez = A[2] + dz * tt - v[2];
              if (ex * ex + ey * ey + ez * ez <= 25) splits[e].push([tt, v]);
            }
        splits[e].sort((u, w) => u[0] - w[0]);
      }
      if (!splits[0].length && !splits[1].length && !splits[2].length) {
        out.push(...P[0], ...P[1], ...P[2]);
        continue;
      }
      changed = true;
      // polygon with extra boundary points, then fan from the first vertex
      const poly = [];
      for (let e = 0; e < 3; e++) {
        poly.push(P[e]);
        for (const [, v] of splits[e]) poly.push([v[0] / Q, v[1] / Q, v[2] / Q]);
      }
      for (let i = 1; i < poly.length - 1; i++) out.push(...poly[0], ...poly[i], ...poly[i + 1]);
    }
    t = new Float32Array(out);
    if (!changed) break;
  }
  return t;
}
