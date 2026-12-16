import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const defaultDir = () => process.env.NAMEFORGE_HOME || path.join(os.homedir(), '.nameforge');

export function loadConfig(dir = defaultDir()) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'bridge.json');
  let cfg = { token: '', printers: [], slicer: { enabled: false, command: '' } };
  try {
    cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    /* first run */
  }
  if (!cfg.token) cfg.token = crypto.randomBytes(24).toString('base64url');
  const save = () => fs.writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  save();
  return { cfg, save, file, dir };
}

export const newPrinterId = () => crypto.randomBytes(5).toString('hex');
const SECRET = ['apiKey', 'accessCode'];
export const publicPrinter = (p) =>
  Object.fromEntries(
    Object.entries(p)
      .filter(([k]) => !SECRET.includes(k))
      .concat(SECRET.map((k) => [`has${k[0].toUpperCase()}${k.slice(1)}`, !!p[k]])),
  );
