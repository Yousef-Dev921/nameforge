import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/core/geom.js';
import { rt } from './helpers.js';

const font = rt.font('cairo');
const pieces = (text) =>
  G.rings(
    G.union(
      G.fromContours(rt.shaper.layout(text, font).contours.map((c) => c.map(([x, y]) => [x / 100, y / 100]))),
    ),
  ).length;

test('Arabic letters are joined (contextual shaping)', () => {
  // joined "ببب" has fewer separate outlines than three isolated letters
  assert.ok(pieces('ببب') < pieces('ب ب ب'));
});

test('lam-alef ligature is applied', () => {
  const lig = rt.shaper.layout('لا', font);
  const sep = rt.shaper.layout('ل ا', font);
  assert.ok(lig.width < sep.width);
});

test('mixed Arabic and English keep bidi order', () => {
  const { contours, width } = rt.shaper.layout('ب A', font);
  const A = rt.shaper.layout('A', font).width;
  const xs = contours.flat().map((p) => p[0]);
  const x0 = Math.min(...xs);
  // the leftmost ink belongs to the Latin A in an RTL paragraph that starts with Arabic
  const leftmost = contours.filter((c) => Math.min(...c.map((p) => p[0])) === x0)[0];
  assert.ok(Math.max(...leftmost.map((p) => p[0])) <= x0 + A * 1.05);
  assert.ok(width > A);
});

test('diacritics are stripped by default and kept on request', () => {
  const stripped = rt.shaper.layout('سُلَيْمَان', font, { stripMarks: true });
  const kept = rt.shaper.layout('سُلَيْمَان', font, { stripMarks: false });
  assert.ok(kept.contours.length > stripped.contours.length);
});

test('unsupported characters are listed', () => {
  assert.deepEqual(rt.shaper.layout('A❤', font).dropped, ['❤']);
});

test('font inspection reports coverage', () => {
  const i = rt.shaper.inspect(font);
  assert.ok(i.ok && i.hasLatin && i.hasArabic);
  assert.equal(rt.shaper.inspect({ id: 'junk', bytes: new Uint8Array([1, 2, 3, 4]) }).ok, false);
});
