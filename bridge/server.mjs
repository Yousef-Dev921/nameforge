// NameForge Bridge: a small local server that lets the web app send finished parts to printers on your network.
// Browsers cannot talk to most printers directly (HTTPS pages may not call http:// devices, CORS, raw TCP for Bambu),
// so this runs on YOUR computer, listens on localhost only and requires a pairing token.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadConfig, newPrinterId, publicPrinter, defaultDir } from './config.mjs';
import { isLanHost } from './net.mjs';
import { slice } from './slicer.mjs';
import { discover } from './discover.mjs';
import { moonraker, octoprint, prusalink } from './drivers/http.mjs';
import { bambu } from './drivers/bambu.mjs';

export const VERSION = '1.0.0';
export const DRIVERS = { moonraker, octoprint, prusalink, bambu };
const MAX_BODY = 80 * 1024 * 1024;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const same = (a, b) => {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const json = (res, code, body, extra = {}) => {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > MAX_BODY) {
        reject(Object.assign(new Error('file too large'), { code: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

export function createBridge({
  host = '127.0.0.1',
  port = 8765,
  dir = defaultDir(),
  allowOrigins = [],
  serveApp = '',
} = {}) {
  const { cfg, save } = loadConfig(dir);
  const origins = new Set(allowOrigins.map((o) => o.replace(/\/$/, '')));
  const originOk = (o) =>
    !o ||
    o === 'null' /* file:// */ ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) ||
    origins.has(o);

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const url = new URL(req.url, 'http://x');
    const cors =
      origin && originOk(origin)
        ? {
            'Access-Control-Allow-Origin': origin,
            Vary: 'Origin',
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
            'Access-Control-Allow-Private-Network': 'true',
            'Access-Control-Max-Age': '600',
          }
        : {};
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(origin && originOk(origin) ? 204 : 403, cors);
        return res.end();
      }
      if (origin && !originOk(origin))
        return json(
          res,
          403,
          { error: 'origin not allowed; start the bridge with --allow-origin ' + origin },
          cors,
        );

      if (!url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname);
      if (url.pathname === '/api/health')
        return json(res, 200, { name: 'nameforge-bridge', version: VERSION, auth: true }, cors);

      const auth = req.headers.authorization || '';
      if (!auth.startsWith('Bearer ') || !same(auth.slice(7), cfg.token))
        return json(res, 401, { error: 'missing or wrong token' }, cors);

      if (req.method === 'GET' && url.pathname === '/api/printers')
        return json(
          res,
          200,
          {
            printers: cfg.printers.map(publicPrinter),
            drivers: Object.values(DRIVERS).map(({ type, label, defaultPort, needsGcode }) => ({
              type,
              label,
              defaultPort,
              needsGcode,
            })),
          },
          cors,
        );
      if (req.method === 'POST' && url.pathname === '/api/printers') {
        const b = JSON.parse((await readBody(req)).toString() || '{}');
        const err = validatePrinter(b);
        if (err) return json(res, 400, { error: err }, cors);
        const p = {
          id: newPrinterId(),
          name: String(b.name).slice(0, 60),
          type: b.type,
          host: b.host,
          port: b.port ? Number(b.port) : undefined,
          apiKey: b.apiKey || '',
          accessCode: b.accessCode || '',
          serial: b.serial || '',
        };
        cfg.printers.push(p);
        save();
        return json(res, 201, { printer: publicPrinter(p) }, cors);
      }
      let m;
      if (req.method === 'DELETE' && (m = url.pathname.match(/^\/api\/printers\/([\w-]+)$/))) {
        cfg.printers = cfg.printers.filter((p) => p.id !== m[1]);
        save();
        return json(res, 200, { ok: true }, cors);
      }
      if (req.method === 'POST' && (m = url.pathname.match(/^\/api\/printers\/([\w-]+)\/test$/))) {
        const p = cfg.printers.find((x) => x.id === m[1]);
        if (!p) return json(res, 404, { error: 'unknown printer' }, cors);
        try {
          return json(res, 200, await DRIVERS[p.type].test(p), cors);
        } catch (e) {
          return json(res, 200, { ok: false, detail: e.message }, cors);
        }
      }
      if (req.method === 'GET' && url.pathname === '/api/discover')
        return json(res, 200, { found: await discover(Number(url.searchParams.get('ms')) || 4000) }, cors);
      if (url.pathname === '/api/slicer') {
        if (req.method === 'PUT') {
          const b = JSON.parse((await readBody(req)).toString() || '{}');
          cfg.slicer = { enabled: !!b.enabled, command: String(b.command || '').slice(0, 1000) };
          save();
        }
        return json(res, 200, { slicer: cfg.slicer }, cors);
      }
      if (req.method === 'POST' && url.pathname === '/api/send')
        return json(res, 200, await send(url, await readBody(req)), cors);
      return json(res, 404, { error: 'not found' }, cors);
    } catch (e) {
      return json(res, e.code === 413 ? 413 : e.status || 500, { error: e.message }, cors);
    }
  });

  function validatePrinter(b) {
    if (!b || typeof b !== 'object') return 'bad request';
    if (!DRIVERS[b.type]) return 'unknown printer type';
    if (!b.name || !String(b.name).trim()) return 'name is required';
    if (!isLanHost(b.host)) return 'host must be a local-network address (192.168.x.x, 10.x.x.x, *.local …)';
    if (b.port && !(Number(b.port) > 0 && Number(b.port) < 65536)) return 'bad port';
    if (b.type === 'bambu' && !b.accessCode) return 'Bambu printers need the LAN access code';
    return null;
  }

  async function send(url, body) {
    const p = cfg.printers.find((x) => x.id === url.searchParams.get('printer'));
    if (!p) throw Object.assign(new Error('unknown printer'), { status: 404 });
    const name = (url.searchParams.get('name') || 'nameforge.3mf').replace(/[^\w.\- ]+/g, '_').slice(0, 80);
    const wantPrint = url.searchParams.get('print') === '1';
    if (!body.length) throw Object.assign(new Error('empty file'), { status: 400 });
    const drv = DRIVERS[p.type];
    const steps = [];
    const lower = name.toLowerCase();
    const isGcode = /\.(gcode|bgcode)$/.test(lower),
      sliced3mf = lower.endsWith('.gcode.3mf');
    let data = body,
      outName = name;
    if (!isGcode && !sliced3mf) {
      // geometry (STL / 3MF): printers cannot print this until it is sliced
      if (cfg.slicer.enabled && cfg.slicer.command) {
        const t0 = Date.now();
        const ext = drv.needsGcode ? '.gcode' : '.gcode.3mf';
        const r = await slice(cfg.slicer.command, { name, data: body, ext }).catch((e) => {
          throw Object.assign(new Error('slicing failed: ' + e.message), { status: 422 });
        });
        data = r.data;
        outName = r.name;
        steps.push({ step: 'slice', ok: true, ms: Date.now() - t0 });
      } else if (drv.needsGcode) {
        throw Object.assign(
          new Error(
            'This printer needs sliced G-code. Set a slicer command in the bridge, or slice in your slicer and send the G-code.',
          ),
          { status: 422, code: 'needs-slicing' },
        );
      } else
        steps.push({
          step: 'slice',
          ok: false,
          note: 'no slicer configured: file stored on the printer but cannot be printed until sliced',
        });
    }
    const sliced = isGcode || sliced3mf || steps.some((s) => s.step === 'slice' && s.ok);
    const r = await drv.upload(p, { name: outName, data, print: wantPrint && sliced, sliced });
    steps.push({ step: 'upload', ok: true, file: r.uploaded });
    if (wantPrint)
      steps.push({
        step: 'start',
        ok: !!r.started,
        note: r.started ? '' : 'not started (needs a sliced file)',
      });
    return { ok: true, printer: p.name, steps, started: !!r.started };
  }

  function serveStatic(res, pathname) {
    if (!serveApp) return json(res, 404, { error: 'not found' });
    const file = path.resolve(serveApp);
    if (pathname !== '/' && pathname !== '/index.html') return json(res, 404, { error: 'not found' });
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(file).pipe(res);
  }

  return {
    server,
    cfg,
    token: cfg.token,
    listen: () => new Promise((resolve) => server.listen(port, host, () => resolve(server.address()))),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export { root };
