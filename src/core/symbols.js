import * as G from './geom.js';

const poly = (pts, size, cx, cy) => [
  pts.map(([x, y]) => ({ X: Math.round((cx + x * size) * G.S), Y: Math.round((cy + y * size) * G.S) })),
];
export const SYMBOLS = [
  { id: 'none', name: 'None' },
  { id: 'star', name: 'Star' },
  { id: 'heart', name: 'Heart' },
  { id: 'flower', name: 'Flower' },
  { id: 'bolt', name: 'Lightning' },
];

export function makeSymbol(kind, size, cx, cy) {
  let p = [];
  if (kind === 'star') {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5,
        r = i % 2 ? 0.2 : 0.5;
      pts.push([Math.cos(a) * r, Math.sin(a) * r - 0.03]);
    }
    p = poly(pts, size, cx, cy);
  } else if (kind === 'heart') {
    const pts = [];
    for (let i = 0; i < 80; i++) {
      const t = (i / 80) * Math.PI * 2;
      pts.push([
        (16 * Math.sin(t) ** 3) / 34,
        (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 34 - 0.02,
      ]);
    }
    p = poly(pts, size, cx, cy);
  } else if (kind === 'flower') {
    const parts = [G.circle(cx, cy, size * 0.17)];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push(G.circle(cx + Math.cos(a) * size * 0.29, cy + Math.sin(a) * size * 0.29, size * 0.2));
    }
    p = G.unionAll(...parts);
  } else if (kind === 'bolt') {
    p = poly(
      [
        [0.17, 0.5],
        [-0.3, -0.06],
        [-0.03, -0.06],
        [-0.17, -0.5],
        [0.3, 0.1],
        [0.04, 0.1],
      ],
      size,
      cx,
      cy,
    );
  } else return [];
  p = G.union(p);
  return G.offset(G.offset(p, -0.25), 0.25); // knock off tips too sharp for a 0.4 nozzle
}
