// Drivers for printers that expose an HTTP API: Moonraker (Klipper), OctoPrint, PrusaLink.
import { hostPort } from '../net.mjs';

const base = (p, port) => `http://${hostPort(p.host, p.port || port)}`;
const timeout = (ms = 15000) => AbortSignal.timeout(ms);
const form = (name, data, extra) => {
  const f = new FormData();
  f.set('file', new Blob([data]), name);
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return f;
};
const hdr = (p) => (p.apiKey ? { 'X-Api-Key': p.apiKey } : {});
async function check(res, what) {
  if (!res.ok)
    throw new Error(`${what}: HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 160)}`);
  return res;
}

export const moonraker = {
  type: 'moonraker',
  label: 'Klipper (Moonraker)',
  needsGcode: true,
  defaultPort: 7125,
  async test(p) {
    const j = await (
      await check(
        await fetch(`${base(p, 7125)}/printer/info`, { headers: hdr(p), signal: timeout() }),
        'Moonraker',
      )
    ).json();
    return { ok: true, detail: `${j.result?.hostname || ''} ${j.result?.software_version || ''}`.trim() };
  },
  async upload(p, { name, data, print }) {
    await check(
      await fetch(`${base(p, 7125)}/server/files/upload`, {
        method: 'POST',
        headers: hdr(p),
        body: form(name, data, { root: 'gcodes', print: print ? 'true' : 'false' }),
        signal: timeout(120000),
      }),
      'Moonraker upload',
    );
    return { uploaded: name, started: !!print };
  },
};

export const octoprint = {
  type: 'octoprint',
  label: 'OctoPrint',
  needsGcode: true,
  defaultPort: 80,
  async test(p) {
    const j = await (
      await check(
        await fetch(`${base(p, 80)}/api/version`, { headers: hdr(p), signal: timeout() }),
        'OctoPrint',
      )
    ).json();
    return { ok: true, detail: `OctoPrint ${j.server || ''}` };
  },
  async upload(p, { name, data, print }) {
    await check(
      await fetch(`${base(p, 80)}/api/files/local`, {
        method: 'POST',
        headers: hdr(p),
        body: form(name, data, { select: 'true', print: print ? 'true' : 'false' }),
        signal: timeout(120000),
      }),
      'OctoPrint upload',
    );
    return { uploaded: name, started: !!print };
  },
};

export const prusalink = {
  type: 'prusalink',
  label: 'PrusaLink',
  needsGcode: true,
  defaultPort: 80,
  async test(p) {
    const j = await (
      await check(
        await fetch(`${base(p, 80)}/api/version`, { headers: hdr(p), signal: timeout() }),
        'PrusaLink',
      )
    ).json();
    return { ok: true, detail: `${j.server || j.text || 'PrusaLink'}` };
  },
  async upload(p, { name, data, print }) {
    await check(
      await fetch(`${base(p, 80)}/api/v1/files/usb/${encodeURIComponent(name)}`, {
        method: 'PUT',
        headers: {
          ...hdr(p),
          'Content-Type': 'application/octet-stream',
          'Print-After-Upload': print ? '?1' : '?0',
          Overwrite: '?1',
        },
        body: data,
        signal: timeout(120000),
      }),
      'PrusaLink upload',
    );
    return { uploaded: name, started: !!print };
  },
};
