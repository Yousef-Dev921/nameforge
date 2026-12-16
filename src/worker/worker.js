// Runs in a Web Worker: HarfBuzz shaping + polygon maths + meshing, off the UI thread.
import * as hb from 'HB';
import { FONT_FILES } from 'FONTS';
import { createShaper } from '../core/shape.js';
import { generate } from '../core/generate.js';

const fonts = FONT_FILES.map((f) => ({
  id: f.id,
  bytes: Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0)),
}));
const shaper = createShaper(hb);

/** Add (or replace) a user-supplied font. Returns what the font covers so the UI can warn. */
export function registerFont(id, bytes) {
  const entry = { id, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) };
  const info = shaper.inspect(entry);
  if (!info.ok) return info;
  const i = fonts.findIndex((f) => f.id === id);
  if (i >= 0) fonts[i] = entry;
  else fonts.push(entry);
  return info;
}

// Shared by the worker and by the main-thread fallback (when a browser refuses blob workers).
export function handle(args) {
  const fontEntry = fonts.find((f) => f.id === args.fontId) || fonts[0];
  const r = generate({ ...args, shaper, fontEntry });
  if (!r) return null;
  if (r.empty) return { empty: true, warnings: r.warnings };
  return {
    style: r.style,
    meta: r.meta,
    est: r.est,
    warnings: r.warnings,
    info: r.info,
    mesh: { tris: r.mesh.tris, volume: r.mesh.volume },
  };
}

if (typeof WorkerGlobalScope !== 'undefined') {
  self.onmessage = (e) => {
    const { id, type, args, font } = e.data;
    try {
      if (type === 'font') return self.postMessage({ id, result: registerFont(font.id, font.bytes) });
      const result = handle(args);
      self.postMessage({ id, result }, result && result.mesh ? [result.mesh.tris.buffer] : []);
    } catch (err) {
      self.postMessage({ id, error: String((err && err.message) || err) });
    }
  };
  // A module worker with top-level await drops messages that arrive before it finishes loading: announce readiness.
  self.postMessage({ ready: true });
}
