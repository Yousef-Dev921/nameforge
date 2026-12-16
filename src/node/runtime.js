// Node-side runtime: loads HarfBuzz and the bundled fonts so the core can run without a browser
// (used by the CLI and the test-suite).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as hb from 'harfbuzzjs';
import { createShaper } from '../core/shape.js';
import { generate } from '../core/generate.js';
import { DEFAULT_SETTINGS } from '../core/estimate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const FONT_DIR = path.join(root, 'assets', 'fonts');

export function loadBundledFonts() {
  const list = JSON.parse(fs.readFileSync(path.join(FONT_DIR, 'fonts.json'), 'utf8'));
  return list.map((f) => ({ ...f, bytes: new Uint8Array(fs.readFileSync(path.join(FONT_DIR, f.file))) }));
}

export function createRuntime({ fonts = loadBundledFonts(), settings = {} } = {}) {
  const shaper = createShaper(hb);
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  const byId = (id) => fonts.find((f) => f.id === id) || fonts[0];
  return {
    fonts,
    shaper,
    settings: merged,
    font: byId,
    addFont(id, bytes) {
      const entry = { id, name: id, bytes };
      fonts.push(entry);
      return shaper.inspect(entry);
    },
    generate(args) {
      const fontEntry = args.fontEntry || byId(args.fontId || 'cairo');
      return generate({ settings: merged, ...args, shaper, fontEntry });
    },
  };
}
