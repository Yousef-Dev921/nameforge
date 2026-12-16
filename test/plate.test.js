import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, bboxXY, mergeOnPlate } from '../src/core/plate.js';
import { gen } from './helpers.js';

test('parts never overlap and never leave the plate', () => {
  const parts = Array.from({ length: 60 }, (_, i) => ({ w: 40 + (i % 7) * 4, h: 18 + (i % 4) * 5 }));
  const { plates, tooBig } = arrange(parts, [180, 180]);
  assert.equal(tooBig.length, 0);
  assert.equal(
    plates.reduce((s, p) => s + p.items.length, 0),
    parts.length,
  );
  for (const pl of plates) {
    for (const it of pl.items) {
      const p = parts[it.index];
      assert.ok(it.x - p.w / 2 >= 0 && it.x + p.w / 2 <= 180 && it.y - p.h / 2 >= 0 && it.y + p.h / 2 <= 180);
    }
    for (let a = 0; a < pl.items.length; a++)
      for (let b = a + 1; b < pl.items.length; b++) {
        const A = pl.items[a],
          B = pl.items[b],
          pa = parts[A.index],
          pb = parts[B.index];
        assert.ok(
          Math.abs(A.x - B.x) >= (pa.w + pb.w) / 2 || Math.abs(A.y - B.y) >= (pa.h + pb.h) / 2,
          'overlap',
        );
      }
  }
});

test('parts bigger than the plate are reported', () => {
  assert.deepEqual(
    arrange(
      [
        { w: 300, h: 10 },
        { w: 10, h: 10 },
      ],
      [180, 180],
    ).tooBig,
    [0],
  );
});

test('merged plate keeps every triangle and lands inside the bed', () => {
  const meshes = ['Ali', 'Yousef', 'يوسف'].map((text) => gen({ text, style: 'formal' }).mesh.tris);
  const { plates } = arrange(meshes.map(bboxXY), [180, 180]);
  const merged = mergeOnPlate(meshes, plates[0].items);
  assert.equal(
    merged.length,
    meshes.reduce((s, m) => s + m.length, 0),
  );
  const bb = bboxXY(merged);
  assert.ok(bb.x0 >= 0 && bb.x1 <= 180 && bb.y0 >= 0 && bb.y1 <= 180);
});
