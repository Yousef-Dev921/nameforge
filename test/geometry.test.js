import test from 'node:test';
import assert from 'node:assert/strict';
import { STYLES } from '../src/core/products.js';
import { checkManifold } from '../src/core/mesh.js';
import { rt, gen, overhangArea } from './helpers.js';

const NAMES = [
  ['Yousef', ''],
  ['يوسف', ''],
  ['كن سعيداً Be Happy', ''],
  ['Sulaiman Al-Qahtani', '0555 123 456'],
  ['عبدالرحمن بن محمد', 'الرياض'],
];

for (const style of Object.keys(STYLES)) {
  test(`${style}: closed, supportless and inside the bed for typical names`, () => {
    for (const [text, text2] of NAMES)
      for (const sizeKey of ['S', 'M', 'L']) {
        const r = gen({ text, text2, style, sizeKey, fontId: STYLES[style].fonts[0] });
        const label = `${style} ${JSON.stringify(text)} ${sizeKey}`;
        assert.ok(r && !r.empty, `${label}: produced a part`);
        const m = checkManifold(r.mesh.tris);
        assert.ok(m.openEdges <= 6, `${label}: ${m.openEdges} open edges`);
        assert.ok(r.mesh.volume > 100, `${label}: positive volume`);
        assert.ok(overhangArea(r.mesh.tris) < 0.05, `${label}: no overhang`);
        assert.ok(
          !r.warnings.some((w) => w.k === 'bed' || w.k === 'holeWall'),
          `${label}: ${JSON.stringify(r.warnings)}`,
        );
        assert.ok(r.est.minutes > 0 && r.est.grams > 0 && r.est.price > 0);
      }
  });
}

test('every bundled font builds every style without throwing', () => {
  for (const f of rt.fonts)
    for (const style of Object.keys(STYLES)) {
      assert.doesNotThrow(() => gen({ text: 'Ali يوسف', style, fontId: f.id }), `${f.id} / ${style}`);
    }
});

test('keychain is one solid piece in Linked mode', async () => {
  const G = await import('../src/core/geom.js');
  for (const text of ['Yousef', 'يوسف', 'Ahmed Ali', 'محمد']) {
    const r = gen({ text, style: 'linked', fontId: 'baloo' });
    assert.equal(G.rings(r.slabs[0].region).length, 1, text);
  }
});

test('characters missing from the font are reported, not silently printed as boxes', () => {
  const r = gen({ text: 'فاطمة ❤', style: 'formal' });
  assert.ok(r.warnings.some((w) => w.k === 'dropped' && w.chars.includes('❤')));
  const only = gen({ text: '❤', style: 'formal' });
  assert.equal(only.empty, true);
});

test('empty and whitespace-only text yields nothing', () => {
  assert.equal(gen({ text: '   ', style: 'formal' }), null);
});

test('printer bed warning appears when the part cannot fit', () => {
  const r = gen({
    text: 'Mohammed Al-Qahtani 2026',
    text2: 'x',
    style: 'markClassic',
    sizeKey: 'L',
    params: { length: 180 },
    settings: { printer: 'generic', ...rt.settings },
  });
  assert.ok(r.warnings.some((w) => w.k === 'bed'));
});

test('user parameters change the geometry', () => {
  const a = gen({ text: 'Ali', style: 'formal' });
  const b = gen({ text: 'Ali', style: 'formal', params: { holeD: 6, baseT: 3 } });
  assert.ok(b.meta.thickness > a.meta.thickness);
  assert.ok(b.mesh.volume > a.mesh.volume);
});

test('layer heights follow the nozzle', () => {
  for (const [nozzle, layer] of [
    [0.2, 0.1],
    [0.4, 0.2],
    [0.6, 0.3],
  ]) {
    const r = gen({ text: 'Ali', style: 'formal', settings: { ...rt.settings, nozzle } });
    const t = r.meta.thickness / layer;
    assert.ok(
      Math.abs(t - Math.round(t)) < 1e-3,
      `nozzle ${nozzle}: ${r.meta.thickness} is not a multiple of ${layer}`,
    );
  }
});
