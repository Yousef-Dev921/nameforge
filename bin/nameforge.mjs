#!/usr/bin/env node
// NameForge command line: generate printable STL / 3MF files without opening the web app.
import fs from 'node:fs';
import path from 'node:path';
import { createRuntime } from '../src/node/runtime.js';
import { PRODUCTS, STYLES } from '../src/core/products.js';
import { PRINTERS, printerById } from '../src/core/printers.js';
import { toSTL, to3MF, to3MFParts, toZip } from '../src/core/export.js';
import { arrange, bboxXY } from '../src/core/plate.js';
import { checkManifold } from '../src/core/mesh.js';

const HELP = `NameForge - printable names for 3D printers

Usage:
  nameforge --text "Yousef" [options]
  nameforge --batch names.txt --plate [options]

Options:
  --text <s>          Name or phrase (Arabic, English or both)
  --text2 <s>         Optional second line
  --batch <file>      One name per line (use instead of --text)
  --style <id>        ${Object.keys(STYLES).join(' | ')}   (default: formal)
  --font <id>         Bundled font id (see --list-fonts); default depends on style
  --size <S|M|L>      Default M
  --symbol <id>       none | star | heart | flower | bolt
  --printer <id>      ${PRINTERS.map((p) => p.id).join(' | ')}   (default: a1mini)
  --nozzle <mm>       0.2 | 0.4 | 0.6   (default 0.4)
  --param k=v         Product parameter, repeatable (e.g. --param holeD=5 --param baseT=2.4)
  --format <f>        stl | 3mf | both   (default: both)
  --plate             Pack all batch items onto build plates (one 3MF per plate)
  --out <dir>         Output directory (default: ./nameforge-out)
  --zip               Also write everything as one .zip
  --list-fonts        Print the bundled fonts and exit
  --list-styles       Print styles and their parameters and exit
  -h, --help
`;

function parse(argv) {
  const o = { param: {}, format: 'both', out: 'nameforge-out' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[++i];
    };
    if (a === '--param') {
      const [k, v] = val().split('=');
      o.param[k] = v === 'true' ? true : v === 'false' ? false : Number(v);
    } else if (a === '--plate' || a === '--zip' || a === '--list-fonts' || a === '--list-styles')
      o[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else if (a.startsWith('--')) o[a.slice(2)] = val();
    else throw new Error(`Unexpected argument: ${a}`);
  }
  return o;
}

const slug = (s) =>
  s
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'item';

async function main() {
  const o = parse(process.argv.slice(2));
  if (o.help || process.argv.length <= 2) {
    console.log(HELP);
    return;
  }
  const rt = createRuntime({ settings: { printer: o.printer || 'a1mini', nozzle: Number(o.nozzle || 0.4) } });
  if (o.listFonts) {
    for (const f of rt.fonts) console.log(`${f.id.padEnd(10)} ${f.name}${f.fine ? '  (fine strokes)' : ''}`);
    return;
  }
  if (o.listStyles) {
    for (const s of Object.values(STYLES))
      console.log(`${s.id.padEnd(14)} ${PRODUCTS[s.product].name.padEnd(16)} ${s.blurb}`);
    console.log('\nParameters:');
    for (const p of Object.values(PRODUCTS))
      console.log(`  ${p.id}: ${p.params.map((q) => `${q.key}=${q.def}`).join(', ')}`);
    return;
  }
  const style = o.style || 'formal';
  if (!STYLES[style]) throw new Error(`Unknown style "${style}". Try --list-styles.`);
  const names = o.batch
    ? fs
        .readFileSync(o.batch, 'utf8')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [o.text];
  if (!names[0]) throw new Error('Nothing to make: pass --text or --batch.');

  fs.mkdirSync(o.out, { recursive: true });
  const printer = printerById(o.printer || 'a1mini', o.bed ? o.bed.split('x').map(Number) : undefined);
  const built = names.map((name) => {
    const r = rt.generate({
      text: name,
      text2: o.text2 || '',
      style,
      fontId: o.font || STYLES[style].fonts[0],
      sizeKey: o.size || 'M',
      symbol: o.symbol || 'none',
      params: o.param,
    });
    if (!r) throw new Error(`Could not build "${name}"`);
    if (r.empty) throw new Error(`"${name}": ${r.warnings.map((w) => w.chars).join(' ')} not in this font`);
    return { name, r };
  });
  const files = {};
  const write = (file, data) => {
    fs.writeFileSync(path.join(o.out, file), data);
    files[file] = data;
  };

  if (o.plate) {
    const meshes = built.map((b) => b.r.mesh.tris);
    const boxes = meshes.map(bboxXY);
    const { plates, tooBig } = arrange(boxes, [printer.bed[0], printer.bed[1]]);
    if (tooBig.length)
      console.warn(`Skipped (bigger than the plate): ${tooBig.map((i) => built[i].name).join(', ')}`);
    plates.forEach((pl, n) => {
      const parts = pl.items.map((it) => {
        const bb = boxes[it.index];
        return {
          tris: shift(meshes[it.index], -bb.cx, -bb.cy),
          x: it.x,
          y: it.y,
          name: built[it.index].name,
        };
      });
      write(`plate-${n + 1}.3mf`, to3MFParts(parts, { title: `NameForge plate ${n + 1}` }));
      console.log(`plate-${n + 1}.3mf  ${parts.length} parts`);
    });
  } else {
    built.forEach(({ name, r }, i) => {
      const base = `${String(i + 1).padStart(3, '0')}-${slug(name)}-${style}`;
      if (o.format !== '3mf') write(`${base}.stl`, toSTL(r.mesh.tris, base));
      if (o.format !== 'stl')
        write(
          `${base}.3mf`,
          to3MF(r.mesh.tris, { title: base, bedCenter: [printer.bed[0] / 2, printer.bed[1] / 2] }),
        );
      const m = checkManifold(r.mesh.tris);
      console.log(
        `${base}  ${r.meta.w.toFixed(1)}x${r.meta.h.toFixed(1)}x${r.meta.thickness.toFixed(1)} mm  ~${r.est.minutes.toFixed(0)} min  ${r.est.grams.toFixed(1)} g${m.openEdges ? `  (${m.openEdges} open edges)` : ''}${r.warnings.length ? `  warnings: ${r.warnings.map((w) => w.k).join(',')}` : ''}`,
      );
    });
  }
  if (o.zip) {
    fs.writeFileSync(path.join(o.out, 'nameforge.zip'), toZip(files));
    console.log('nameforge.zip');
  }
}

function shift(tris, dx, dy) {
  const t = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) {
    t[i] = tris[i] + dx;
    t[i + 1] = tris[i + 1] + dy;
    t[i + 2] = tris[i + 2];
  }
  return t;
}

main().catch((e) => {
  console.error(`nameforge: ${e.message}`);
  process.exit(1);
});
