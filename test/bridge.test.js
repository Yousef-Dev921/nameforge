import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createBridge } from '../bridge/server.mjs';
import { isLanHost } from '../bridge/net.mjs';
import { splitCommand } from '../bridge/slicer.mjs';
import { startPayload } from '../bridge/drivers/bambu.mjs';

// ---- a mock printer that records what it receives ----------------------------------------------------------
function mockPrinter() {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const rec = { method: req.method, url: req.url, headers: req.headers, body };
    if ((req.headers['content-type'] || '').startsWith('multipart/')) {
      const form = await new Request('http://x/', {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] },
        body,
        duplex: 'half',
      }).formData();
      rec.form = Object.fromEntries(
        [...form.entries()].map(([k, v]) => [
          k,
          typeof v === 'string' ? v : { name: v.name, text: '(file)', size: v.size },
        ]),
      );
      rec.fileText = await form.get('file')?.text?.();
    }
    seen.push(rec);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({ result: { hostname: 'mock', software_version: 'v1' }, server: '1.9', done: true }),
    );
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ server, seen, port: server.address().port })),
  );
}

async function setup(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nf-bridge-'));
  const bridge = createBridge({ port: 0, dir, ...opts });
  const addr = await bridge.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  const call = (p, init = {}) =>
    fetch(base + p, {
      ...init,
      headers: { Authorization: `Bearer ${bridge.token}`, ...(init.headers || {}) },
    });
  return { bridge, base, call, dir };
}

test('LAN guard accepts local addresses and refuses the public internet', () => {
  for (const h of [
    '192.168.1.20',
    '10.0.0.5',
    '172.20.1.1',
    '127.0.0.1',
    'printer.local',
    'mainsail',
    'fe80::1',
  ])
    assert.ok(isLanHost(h), h);
  for (const h of [
    '8.8.8.8',
    '1.1.1.1',
    'example.com',
    '172.32.0.1',
    '192.168.1.1/admin',
    'a@b',
    '',
    'x'.repeat(300),
  ])
    assert.ok(!isLanHost(h), h);
});

test('slicer command templates split like a shell would, without a shell', () => {
  assert.deepEqual(splitCommand('slicer --out "{output}" --cfg \'my file.ini\' {input}'), [
    'slicer',
    '--out',
    '{output}',
    '--cfg',
    'my file.ini',
    '{input}',
  ]);
});

test('Bambu start message points at the file on the SD card', () => {
  const p = startPayload('yousef.gcode.3mf').print;
  assert.equal(p.command, 'project_file');
  assert.equal(p.url, 'file:///sdcard/yousef.gcode.3mf');
  assert.equal(p.subtask_name, 'yousef');
});

test('health is public, everything else needs the token', async () => {
  const { bridge, base } = await setup();
  assert.equal((await fetch(base + '/api/health')).status, 200);
  assert.equal((await fetch(base + '/api/printers')).status, 401);
  assert.equal(
    (await fetch(base + '/api/printers', { headers: { Authorization: 'Bearer nope' } })).status,
    401,
  );
  assert.equal(
    (await fetch(base + '/api/printers', { headers: { Authorization: `Bearer ${bridge.token}` } })).status,
    200,
  );
  await bridge.close();
});

test('CORS: unknown web origins are refused, localhost and listed origins are allowed', async () => {
  const { bridge, base } = await setup({ allowOrigins: ['https://me.github.io'] });
  assert.equal(
    (await fetch(base + '/api/health', { headers: { Origin: 'https://evil.example' } })).status,
    403,
  );
  const ok = await fetch(base + '/api/health', { headers: { Origin: 'https://me.github.io' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://me.github.io');
  const pre = await fetch(base + '/api/send', {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:3000' },
  });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-private-network'), 'true');
  await bridge.close();
});

test('printers are validated: LAN only, known type, secrets never returned', async () => {
  const { bridge, call } = await setup();
  const add = (b) => call('/api/printers', { method: 'POST', body: JSON.stringify(b) });
  assert.equal((await add({ name: 'x', type: 'moonraker', host: '8.8.8.8' })).status, 400);
  assert.equal((await add({ name: 'x', type: 'nope', host: '192.168.1.5' })).status, 400);
  assert.equal((await add({ name: 'b', type: 'bambu', host: '192.168.1.5' })).status, 400); // needs access code
  const r = await add({ name: 'Voron', type: 'moonraker', host: '192.168.1.5', apiKey: 'SECRET' });
  assert.equal(r.status, 201);
  const list = await (await call('/api/printers')).json();
  assert.equal(list.printers.length, 1);
  assert.ok(!JSON.stringify(list).includes('SECRET'));
  assert.equal(list.printers[0].hasApiKey, true);
  await bridge.close();
});

for (const [type, check] of [
  [
    'moonraker',
    (rec) => {
      assert.equal(rec.url, '/server/files/upload');
      assert.equal(rec.form.print, 'true');
      assert.match(rec.fileText, /G28/);
    },
  ],
  [
    'octoprint',
    (rec) => {
      assert.equal(rec.url, '/api/files/local');
      assert.equal(rec.form.print, 'true');
      assert.equal(rec.headers['x-api-key'], 'K');
    },
  ],
  [
    'prusalink',
    (rec) => {
      assert.match(rec.url, /^\/api\/v1\/files\/usb\/part\.gcode$/);
      assert.equal(rec.method, 'PUT');
      assert.equal(rec.headers['print-after-upload'], '?1');
      assert.match(rec.body.toString(), /G28/);
    },
  ],
]) {
  test(`${type}: uploads G-code and starts the print`, async () => {
    const mock = await mockPrinter();
    const { bridge, call } = await setup();
    const id = (
      await (
        await call('/api/printers', {
          method: 'POST',
          body: JSON.stringify({ name: type, type, host: '127.0.0.1', port: mock.port, apiKey: 'K' }),
        })
      ).json()
    ).printer.id;
    const t = await (await call(`/api/printers/${id}/test`, { method: 'POST' })).json();
    assert.equal(t.ok, true);
    const res = await call(`/api/send?printer=${id}&name=part.gcode&print=1`, {
      method: 'POST',
      body: 'G28\nG1 X1 E1\n',
    });
    const j = await res.json();
    assert.equal(res.status, 200, JSON.stringify(j));
    assert.equal(j.started, true);
    check(mock.seen.at(-1));
    mock.server.close();
    await bridge.close();
  });
}

test('geometry is refused (not silently uploaded) when no slicer is configured', async () => {
  const mock = await mockPrinter();
  const { bridge, call } = await setup();
  const id = (
    await (
      await call('/api/printers', {
        method: 'POST',
        body: JSON.stringify({ name: 'm', type: 'moonraker', host: '127.0.0.1', port: mock.port }),
      })
    ).json()
  ).printer.id;
  const res = await call(`/api/send?printer=${id}&name=part.3mf&print=1`, {
    method: 'POST',
    body: 'fake 3mf',
  });
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /sliced/i);
  assert.equal(mock.seen.filter((r) => r.url.includes('upload')).length, 0);
  mock.server.close();
  await bridge.close();
});

test('with a slicer command the bridge slices first, then uploads the G-code', async () => {
  const mock = await mockPrinter();
  const { bridge, call } = await setup();
  const fake = path.resolve('test/fixtures/fake-slicer.mjs');
  await call('/api/slicer', {
    method: 'PUT',
    body: JSON.stringify({ enabled: true, command: `node "${fake}" {input} {output}` }),
  });
  const id = (
    await (
      await call('/api/printers', {
        method: 'POST',
        body: JSON.stringify({ name: 'm', type: 'moonraker', host: '127.0.0.1', port: mock.port }),
      })
    ).json()
  ).printer.id;
  const res = await call(`/api/send?printer=${id}&name=yousef.3mf&print=0`, {
    method: 'POST',
    body: 'fake 3mf bytes',
  });
  const j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  assert.deepEqual(
    j.steps.map((s) => s.step),
    ['slice', 'upload'],
  );
  const up = mock.seen.find((r) => r.url === '/server/files/upload');
  assert.equal(up.form.print, 'false');
  assert.match(up.fileText, /fake gcode for yousef\.3mf/);
  mock.server.close();
  await bridge.close();
});

test('oversized uploads are rejected', async () => {
  const { bridge, call } = await setup();
  const id = (
    await (
      await call('/api/printers', {
        method: 'POST',
        body: JSON.stringify({ name: 'm', type: 'moonraker', host: '127.0.0.1', port: 9 }),
      })
    ).json()
  ).printer.id;
  const big = Readable.from(
    (function* () {
      for (let i = 0; i < 90; i++) yield Buffer.alloc(1024 * 1024);
    })(),
  );
  const res = await call(`/api/send?printer=${id}&name=a.gcode`, {
    method: 'POST',
    body: big,
    duplex: 'half',
  }).catch((e) => ({ status: 'closed', e }));
  assert.ok(res.status === 413 || res.status === 'closed');
  await bridge.close();
});
