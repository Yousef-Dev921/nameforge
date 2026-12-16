#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createBridge, root, VERSION } from '../bridge/server.mjs';

const argv = process.argv.slice(2);
const opt = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : d;
};
const all = (n) => argv.flatMap((a, i) => (a === n ? [argv[i + 1]] : []));
if (argv.includes('-h') || argv.includes('--help')) {
  console.log(`NameForge Bridge ${VERSION}
Lets the NameForge web app send parts to printers on your network.

  nameforge-bridge [--port 8765] [--host 127.0.0.1] [--allow-origin https://your-site] [--serve-app [file]]

  --allow-origin <url>   Let that web page (e.g. the GitHub Pages site) talk to the bridge. Repeatable.
  --serve-app [file]     Also serve the offline app (default dist/index.html) at http://127.0.0.1:PORT/
  --home <dir>           Config folder (default ~/.nameforge, files are private to you)
The bridge only listens on localhost unless you pass --host, only talks to local-network printers,
and every request needs the pairing token printed at start-up.`);
  process.exit(0);
}
const host = opt('--host', '127.0.0.1'),
  port = Number(opt('--port', 8765));
let serveApp = '';
if (argv.includes('--serve-app')) {
  const v = opt('--serve-app', '');
  serveApp = v && !v.startsWith('--') ? v : path.join(root, 'dist', 'index.html');
  if (!fs.existsSync(serveApp)) {
    console.error(`--serve-app: ${serveApp} not found (run npm run build)`);
    process.exit(1);
  }
}
if (opt('--home')) process.env.NAMEFORGE_HOME = opt('--home');
const b = createBridge({ host, port, allowOrigins: all('--allow-origin'), serveApp });
const addr = await b.listen();
const base = `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${addr.port}`;
console.log(`NameForge Bridge ${VERSION} listening on ${base}`);
console.log(`\nPairing token (paste it into NameForge → Printers):\n\n  ${b.token}\n`);
if (serveApp) console.log(`App:  ${base}/#bridge=${b.token}`);
if (host !== '127.0.0.1')
  console.log(
    'WARNING: listening beyond localhost. Anyone on your network who gets the token can send files to your printers.',
  );
