// node build.mjs  ->  dist/index.html (one self-contained file: app + fonts + HarfBuzz wasm; works offline from file://)
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const FONTS = JSON.parse(fs.readFileSync('assets/fonts/fonts.json', 'utf8'));
fs.rmSync('build', { recursive: true, force: true });
fs.mkdirSync('build/hb', { recursive: true });
for (const f of ['harfbuzz.js', 'index.mjs'])
  fs.copyFileSync(`node_modules/harfbuzzjs/dist/${f}`, `build/hb/${f}`);
// the wasm is embedded, so never resolve it relative to import.meta.url (a blob: URL inside the worker)
const hbjs = fs.readFileSync('build/hb/harfbuzz.js', 'utf8');
if (!hbjs.includes('new URL("harfbuzz.wasm",import.meta.url).href'))
  throw new Error('harfbuzz.js layout changed');
fs.writeFileSync(
  'build/hb/harfbuzz.js',
  hbjs.replace('new URL("harfbuzz.wasm",import.meta.url).href', '"harfbuzz.wasm"'),
);
let idx = fs.readFileSync('build/hb/index.mjs', 'utf8');
if (!idx.includes('init(await createHarfBuzz());')) throw new Error('harfbuzzjs layout changed');
idx =
  'import { HB_WASM } from "./wasm.js";\n' +
  idx.replace('init(await createHarfBuzz());', 'init(await createHarfBuzz({ wasmBinary: HB_WASM }));');
fs.writeFileSync('build/hb/index.mjs', idx);
const wasm = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz.wasm').toString('base64');
fs.writeFileSync(
  'build/hb/wasm.js',
  `const b=atob("${wasm}");export const HB_WASM=Uint8Array.from(b,c=>c.charCodeAt(0));`,
);

let fl = 'export const FONT_FILES = [\n',
  fn = 'export const FONT_FILES = [\n';
for (const f of FONTS) {
  const meta = `id: ${JSON.stringify(f.id)}, name: ${JSON.stringify(f.name)}, fine: ${!!f.fine}, license: ${JSON.stringify(f.license)}, copyright: ${JSON.stringify(f.copyright)}`;
  fn += `  { ${meta} },\n`;
  fl += `  { ${meta}, b64: ${JSON.stringify(fs.readFileSync(path.join('assets/fonts', f.file)).toString('base64'))} },\n`;
}
fl += '];\n';
fn += '];\n';
fs.writeFileSync('build/fonts.js', fl);
fs.writeFileSync('build/fontnames.js', fn);

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const common = {
  define: { __VERSION__: JSON.stringify(pkg.version) },
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  write: false,
  minify: true,
  external: ['module'],
  legalComments: 'none',
};
const wr = await build({
  ...common,
  entryPoints: ['src/worker/worker.js'],
  alias: { HB: path.resolve('build/hb/index.mjs'), FONTS: path.resolve('build/fonts.js') },
});
const r = await build({
  ...common,
  entryPoints: ['src/app/main.js'],
  alias: { FONTS: path.resolve('build/fontnames.js') },
});
const esc = (t) => t.replace(/<\/script/gi, '<\\/script');
const js = esc(r.outputFiles[0].text);
const worker = esc(wr.outputFiles[0].text);
const css = fs.readFileSync('src/app/style.css', 'utf8');
let html = fs.readFileSync('src/app/index.html', 'utf8');
const logo = fs.readFileSync('src/app/logo.svg', 'utf8').replace(/\s+/g, ' ').trim();
html = html
  .replace('/*CSS*/', () => css)
  .replace('/*SPRITE*/', () => fs.readFileSync('src/app/sprite.html', 'utf8'))
  .replace('/*FAVICON*/', () => encodeURIComponent(logo))
  .replace('/*WORKER*/', () => worker)
  .replace('/*JS*/', () => js);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
console.log('dist/index.html', (html.length / 1e6).toFixed(2), 'MB');
