import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve('bin/nameforge.mjs');
const run = (args) => execFileSync('node', [cli, ...args], { encoding: 'utf8' });

test('CLI writes STL and 3MF for one name', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nf-'));
  run(['--text', 'يوسف', '--style', 'linked', '--out', out]);
  assert.deepEqual(
    fs
      .readdirSync(out)
      .map((f) => path.extname(f))
      .sort(),
    ['.3mf', '.stl'],
  );
});

test('CLI batch + plate packs several names into one 3MF', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nf-'));
  const list = path.join(out, 'names.txt');
  fs.writeFileSync(list, 'Ali\nيوسف\nSulaiman\n');
  run(['--batch', list, '--plate', '--out', out]);
  assert.ok(fs.existsSync(path.join(out, 'plate-1.3mf')));
});

test('CLI rejects unknown styles with a helpful message', () => {
  assert.throws(() => run(['--text', 'x', '--style', 'nope']), /Unknown style/);
});
