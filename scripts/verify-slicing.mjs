#!/usr/bin/env node
// Slice generated parts with a real slicer (OrcaSlicer CLI) and compare with NameForge's own numbers.
//   node scripts/verify-slicing.mjs [--quick] [--json out.json]
// Needs OrcaSlicer: set ORCA_BIN, or install it in /Applications (macOS). Exits 0 when the slicer is missing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRuntime } from '../src/node/runtime.js';
import { STYLES } from '../src/core/products.js';
import { to3MF } from '../src/core/export.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const BIN =
  process.env.ORCA_BIN ||
  [
    '/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer',
    '/usr/bin/orca-slicer',
    '/usr/local/bin/orca-slicer',
  ].find((p) => fs.existsSync(p));
if (!BIN) {
  console.log('OrcaSlicer not found (set ORCA_BIN). Skipping slicer verification.');
  process.exit(0);
}

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : '';
const prof = (n) => path.join(here, 'slicer-profiles', n);
const rt = createRuntime();
const names = quick ? ['Yousef', 'يوسف'] : ['Yousef', 'يوسف', 'Sulaiman Al-Qahtani', 'عبدالرحمن بن محمد'];
const sizes = quick ? ['M'] : ['S', 'M', 'L'];
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nf-slice-'));
const data = path.join(work, 'data');

const rows = [];
let failed = 0;
for (const style of Object.keys(STYLES))
  for (const text of names)
    for (const sizeKey of sizes) {
      const r = rt.generate({
        text,
        text2: style.startsWith('tag') || style.startsWith('wedge') ? '0555 123 456' : '',
        style,
        fontId: STYLES[style].fonts[0],
        sizeKey,
      });
      const file = path.join(work, `${style}-${rows.length}.3mf`);
      fs.writeFileSync(file, to3MF(r.mesh.tris, { title: style, bedCenter: [90, 90] }));
      const out = path.join(work, `out-${rows.length}`);
      fs.mkdirSync(out);
      let log = '',
        ok = true;
      try {
        log = execFileSync(
          BIN,
          [
            '--datadir',
            data,
            '--slice',
            '1',
            '--load-settings',
            `${prof('machine-a1mini.json')};${prof('process-020.json')}`,
            '--load-filaments',
            prof('filament-pla.json'),
            '--outputdir',
            out,
            '--export-statistics',
            file,
          ],
          { encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'] },
        );
      } catch (e) {
        ok = false;
        log = String(e.stdout || '') + String(e.stderr || '');
      }
      const row = {
        style,
        text,
        sizeKey,
        ok,
        model: {
          grams: +r.est.grams.toFixed(2),
          minutes: +r.est.minutes.toFixed(1),
          layers: r.meta.layers,
          volume: +r.meta.volume.toFixed(0),
          footprint: +r.meta.footprint.toFixed(1),
          wallArea: +r.meta.wallArea.toFixed(0),
          thickness: r.meta.thickness,
        },
      };
      const sf = path.join(out, 'plate_1.statistics.json');
      if (ok && fs.existsSync(sf)) {
        const s = JSON.parse(fs.readFileSync(sf, 'utf8')).summary;
        row.slicer = {
          grams: +s.weight.toFixed(2),
          minutes: +(s.time / 60).toFixed(1),
          layers: s.layer_count,
          volume: +s.volume.toFixed(0),
        };
        row.volumeErr = Math.abs(row.slicer.volume - row.model.volume) / row.model.volume; // slicer volume = plastic actually extruded
        row.timeRatio = row.slicer.minutes / row.model.minutes;
        row.layerOk = row.slicer.layers === row.model.layers;
      } else {
        ok = false;
        row.ok = false;
        row.log = log.slice(-300);
      }
      const problems = [];
      if (!row.ok) problems.push('slice failed');
      if (row.slicer && Math.abs(row.slicer.layers - row.model.layers) > 2)
        problems.push(`layers ${row.slicer.layers} != ${row.model.layers}`);
      // the slicer's extruded volume equals the mesh volume only for (nearly) solid parts; thick parts have sparse infill
      if (row.slicer && row.model.thickness <= 2.6 && row.volumeErr > 0.12)
        problems.push(`extruded volume ${(row.volumeErr * 100).toFixed(0)}% off the model`);
      if (/error|fail/i.test(log.replace(/error_|failed_/gi, '')) && row.ok)
        problems.push('slicer reported errors');
      row.problems = problems;
      if (problems.length) failed++;
      rows.push(row);
      console.log(
        `${problems.length ? '✗' : '✓'} ${style.padEnd(14)} ${sizeKey} ${text.padEnd(20)} model ${String(row.model.minutes).padStart(5)} min ${String(row.model.grams).padStart(5)} g | slicer ${row.slicer ? `${String(row.slicer.minutes).padStart(5)} min ${String(row.slicer.grams).padStart(5)} g  layers ${row.slicer.layers}` : 'n/a'}${problems.length ? '  ' + problems.join('; ') : ''}`,
      );
    }
fs.rmSync(work, { recursive: true, force: true });
const slicedRows = rows.filter((r) => r.slicer);
const mape = (f) => (slicedRows.reduce((a, r) => a + f(r), 0) / Math.max(slicedRows.length, 1)) * 100;
const timeErr = mape((r) => Math.abs(r.model.minutes - r.slicer.minutes) / r.slicer.minutes);
const gramErr = mape((r) => Math.abs(r.model.grams - r.slicer.grams) / r.slicer.grams);
const ratios = slicedRows.map((r) => r.timeRatio).sort((a, b) => a - b);
console.log(
  `\n${rows.length} parts sliced, ${failed} with problems.\n` +
    `Filament: mean error ${gramErr.toFixed(1)} %.  Time: mean error ${timeErr.toFixed(1)} %, slicer/model ratio median ${ratios[Math.floor(ratios.length / 2)]?.toFixed(2)} (min ${ratios[0]?.toFixed(2)}, max ${ratios.at(-1)?.toFixed(2)}).`,
);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
process.exit(failed ? 1 : 0);
