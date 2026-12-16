import { createRuntime } from '../src/node/runtime.js';
export const rt = createRuntime();
export const gen = (args) => rt.generate({ fontId: 'cairo', ...args });

/** Count downward-facing triangle area that is not resting on the bed. */
export function overhangArea(tris) {
  let area = 0;
  for (let i = 0; i < tris.length; i += 9) {
    const ux = tris[i + 3] - tris[i],
      uy = tris[i + 4] - tris[i + 1],
      uz = tris[i + 5] - tris[i + 2];
    const vx = tris[i + 6] - tris[i],
      vy = tris[i + 7] - tris[i + 1],
      vz = tris[i + 8] - tris[i + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const a = Math.hypot(nx, ny, nz) / 2;
    if (a < 1e-9) continue;
    if (nz / (2 * a) < -0.05 && (tris[i + 2] + tris[i + 5] + tris[i + 8]) / 3 > 0.01) area += a;
  }
  return area;
}
