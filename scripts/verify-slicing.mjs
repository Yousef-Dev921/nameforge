#!/usr/bin/env node
// Slice generated parts with a real slicer and compare with NameForge's own numbers.
//   node scripts/verify-slicing.mjs [--engine bambu|orca] [--quick] [--json out.json]
//
// bambu  Bambu Studio CLI with Bambu's own A1 mini presets (0.4 nozzle, 0.20 mm Standard, Bambu PLA Basic).
//        Set BAMBU_BIN, or install Bambu Studio in /Applications.
// orca   OrcaSlicer CLI with the A1-mini-like profiles in scripts/slicer-profiles/. Set ORCA_BIN.
// Exits 0 (and says so) when the chosen slicer is not installed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRuntime } from '../src/node/runtime.js';
import { STYLES } from '../src/core/products.js';
import { to3MF } from '../src/core/export.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d = '') => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const quick = args.includes('--quick');
const jsonOut = opt('--json');
const find = (...c) => c.find((p) => p && fs.existsSync(p));

const BAMBU_APP = '/Applications/BambuStudio.app/Contents';
const ENGINES = {
  bambu: {
    bin: find(process.env.BAMBU_BIN, `${BAMBU_APP}/MacOS/BambuStudio`),
    label: 'Bambu Studio (official A1 mini presets)',
    run(bin, file, out, data) {
      const P = `${BAMBU_APP}/Resources/profiles/BBL`;
      execFileSync(
        bin,
        [
          '--datadir',
          data,
          '--slice',
          '1',
          '--load-settings',
          `${P}/machine/Bambu Lab A1 mini 0.4 nozzle.json;${P}/process/0.20mm Standard @BBL A1M.json`,
          '--load-filaments',
          `${P}/filament/Bambu PLA Basic @BBL A1M.json`,
          '--outputdir',
          out,
          file,
        ],
        { encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      const g = fs.readFileSync(path.join(out, 'plate_1.gcode'), 'utf8').slice(0, 4000);
      const t = g.match(/model printing time: (?:(\d+)h )?(?:(\d+)m )?(\d+)s/);
      const layers = +g.match(/total layer number: (\d+)/)[1];
      const volume = +g.match(/total filament volume \[cm\^3\] : ([\d.]+)/)[1]; // the slicer labels mm³ as cm³
      return { minutes: ((+(t[1] || 0) * 60 + +(t[2] || 0)) * 60 + +t[3]) / 60, layers, volume };
    },
  },
  orca: {
    bin: find(
      process.env.ORCA_BIN,
      '/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer',
      '/usr/bin/orca-slicer',
      '/usr/local/bin/orca-slicer',
    ),
    label: 'OrcaSlicer (A1-mini-like profile from scripts/slicer-profiles)',
    run(bin, file, out, data) {
      const prof = (n) => path.join(here, 'slicer-profiles', n);
      execFileSync(
        bin,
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
      const s = JSON.parse(fs.readFileSync(path.join(out, 'plate_1.statistics.json'), 'utf8')).summary;
      return { minutes: s.time / 60, layers: s.layer_count, volume: s.volume };
    },
  },
};

const engineName = opt('--engine') || (ENGINES.bambu.bin ? 'bambu' : 'orca');
const engine = ENGINES[engineName];
if (!engine?.bin) {
  console.log(
    `${engineName} slicer not found (set ${engineName.toUpperCase()}_BIN). Skipping slicer verification.`,
  );
  process.exit(0);
}
console.log(`Slicer: ${engine.label}\n`);

const rt = createRuntime();
const density = rt.settings.density;
const names = quick ? ['Omar', 'عمر'] : ['Omar', 'عمر', 'Layla Al-Qahtani', 'عبدالرحمن بن محمد'];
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
      const n = rows.length;
      const file = path.join(work, `${style}-${n}.3mf`);
      fs.writeFileSync(file, to3MF(r.mesh.tris, { title: style, bedCenter: [90, 90] }));
      const out = path.join(work, `out-${n}`);
      fs.mkdirSync(out);
      const row = {
        style,
        text,
        sizeKey,
        engine: engineName,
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
      const problems = [];
      try {
        const s = engine.run(engine.bin, file, out, data);
        row.slicer = {
          minutes: +s.minutes.toFixed(1),
          layers: s.layers,
          volume: +s.volume.toFixed(0),
          grams: +((s.volume / 1000) * density).toFixed(2),
        };
        row.timeRatio = row.slicer.minutes / row.model.minutes;
        // the slicer's extruded volume equals the mesh volume only for (nearly) solid parts; thick parts have sparse infill
        if (
          row.model.thickness <= 2.6 &&
          Math.abs(row.slicer.volume - row.model.volume) / row.model.volume > 0.12
        )
          problems.push('extruded volume differs from the model by more than 12 %');
        if (Math.abs(row.slicer.layers - row.model.layers) > 2)
          problems.push(`layers ${row.slicer.layers} != ${row.model.layers}`);
      } catch (e) {
        problems.push('slice failed');
        row.log = String(e.stderr || e.message).slice(-300);
      }
      row.problems = problems;
      if (problems.length) failed++;
      rows.push(row);
      const sl = row.slicer;
      console.log(
        `${problems.length ? '✗' : '✓'} ${style.padEnd(14)} ${sizeKey} ${text.padEnd(20)} model ${String(row.model.minutes).padStart(5)} min ${String(row.model.grams).padStart(5)} g | slicer ${sl ? `${String(sl.minutes).padStart(5)} min ${String(sl.grams).padStart(5)} g  layers ${sl.layers}` : 'n/a'}${problems.length ? '  ' + problems.join('; ') : ''}`,
      );
    }
fs.rmSync(work, { recursive: true, force: true });

const sliced = rows.filter((r) => r.slicer);
const mape = (f) => (sliced.reduce((a, r) => a + f(r), 0) / Math.max(sliced.length, 1)) * 100;
const timeErr = mape((r) => Math.abs(r.model.minutes - r.slicer.minutes) / r.slicer.minutes);
const gramErr = mape((r) => Math.abs(r.model.grams - r.slicer.grams) / r.slicer.grams);
const ratios = sliced.map((r) => r.timeRatio).sort((a, b) => a - b);
console.log(
  `\n${rows.length} parts sliced, ${failed} with problems.\n` +
    `Filament: mean error ${gramErr.toFixed(1)} %.  Time: mean error ${timeErr.toFixed(1)} %, slicer/model ratio median ${ratios[Math.floor(ratios.length / 2)]?.toFixed(2)} (min ${ratios[0]?.toFixed(2)}, max ${ratios.at(-1)?.toFixed(2)}).`,
);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
process.exit(failed ? 1 : 0);
