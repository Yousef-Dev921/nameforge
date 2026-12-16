// Packing several parts onto one or more build plates (shelf algorithm) and exporting them.
import { toSTL } from './export.js';

export function bboxXY(tris) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i],
      y = tris[i + 1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

export function translated(tris, dx, dy) {
  const o = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) {
    o[i] = tris[i] + dx;
    o[i + 1] = tris[i + 1] + dy;
    o[i + 2] = tris[i + 2];
  }
  return o;
}

/**
 * Shelf-pack parts onto plates.
 * @param {{w:number,h:number}[]} parts
 * @param {[number,number]} bed usable plate size in mm
 * @returns {{plates:{items:{index:number,x:number,y:number}[]}[], tooBig:number[]}}  x,y = part centre on the plate
 */
export function arrange(parts, bed, { gap = 6, margin = 6 } = {}) {
  const W = bed[0] - margin * 2,
    H = bed[1] - margin * 2;
  const order = parts.map((p, i) => i).sort((a, b) => parts[b].h - parts[a].h || parts[b].w - parts[a].w);
  const plates = [],
    tooBig = [];
  let cur = null;
  const newPlate = () => {
    cur = { items: [], x: 0, y: 0, rowH: 0 };
    plates.push(cur);
  };
  for (const i of order) {
    const p = parts[i];
    if (p.w > W || p.h > H) {
      tooBig.push(i);
      continue;
    }
    if (!cur) newPlate();
    if (cur.x + p.w > W) {
      cur.y += cur.rowH + gap;
      cur.x = 0;
      cur.rowH = 0;
    }
    if (cur.y + p.h > H) {
      newPlate();
    }
    cur.items.push({ index: i, x: margin + cur.x + p.w / 2, y: margin + cur.y + p.h / 2 });
    cur.x += p.w + gap;
    cur.rowH = Math.max(cur.rowH, p.h);
  }
  return { plates: plates.map(({ items }) => ({ items })), tooBig };
}

/** Merge parts (already centred on their own origin) into one triangle soup placed by `placements`. */
export function mergeOnPlate(meshes, items) {
  const chunks = items.map(({ index, x, y }) => {
    const bb = bboxXY(meshes[index]);
    return translated(meshes[index], x - bb.cx, y - bb.cy);
  });
  const out = new Float32Array(chunks.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export const plateSTL = (meshes, items, name) => toSTL(mergeOnPlate(meshes, items), name);
