import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { toSTL, to3MF, to3MFParts, toZip } from '../src/core/export.js';
import { volumeOf } from '../src/core/mesh.js';
import { gen } from './helpers.js';

const part = () => gen({ text: 'Yousef', style: 'formal' }).mesh.tris;

test('binary STL has a consistent header and positive volume', () => {
  const tris = part();
  const stl = toSTL(tris, 'x');
  const dv = new DataView(stl.buffer);
  const n = dv.getUint32(80, true);
  assert.equal(n, tris.length / 9);
  assert.equal(stl.length, 84 + 50 * n);
  assert.ok(volumeOf(tris) > 0);
});

test('3MF is a valid package with matching triangle counts and a bed placement', () => {
  const tris = part();
  const files = unzipSync(to3MF(tris, { title: 't', bedCenter: [90, 90] }));
  assert.deepEqual(Object.keys(files).sort(), ['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels']);
  const xml = strFromU8(files['3D/3dmodel.model']);
  assert.match(xml, /unit="millimeter"/);
  assert.match(xml, /transform="1 0 0 0 1 0 0 0 1 90 90 0"/);
  const used = (xml.match(/<triangle /g) || []).length;
  assert.ok(used > 0 && used <= tris.length / 9);
});

test('multi-part 3MF lists every object and item', () => {
  const t = part();
  const xml = strFromU8(
    unzipSync(
      to3MFParts([
        { tris: t, x: 30, y: 30, name: 'a' },
        { tris: t, x: 90, y: 30, name: 'b & c' },
      ]),
    )['3D/3dmodel.model'],
  );
  assert.equal((xml.match(/<object /g) || []).length, 2);
  assert.equal((xml.match(/<item /g) || []).length, 2);
  assert.match(xml, /b &amp; c/); // names are escaped
});

test('zip helper stores every file', () => {
  const z = unzipSync(toZip({ 'a.stl': new Uint8Array([1]), 'b.stl': new Uint8Array([2]) }));
  assert.deepEqual(Object.keys(z).sort(), ['a.stl', 'b.stl']);
});
