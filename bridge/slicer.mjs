// Optional slicing step. The user supplies the command line of their own slicer; we never use a shell.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Split a command template on whitespace, honouring "double" and 'single' quotes. */
export function splitCommand(s) {
  const out = [];
  let cur = '',
    q = '',
    has = false;
  for (const ch of s) {
    if (q) {
      if (ch === q) q = '';
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (cur || has) {
        out.push(cur);
        cur = '';
        has = false;
      }
    } else cur += ch;
  }
  if (cur || has) out.push(cur);
  return out;
}

/**
 * @param {string} template e.g. 'prusa-slicer --export-gcode --output {output} {input}'
 * @param {{name:string,data:Buffer,ext:string}} job  ext: desired output extension ('.gcode' or '.gcode.3mf')
 */
export async function slice(template, { name, data, ext = '.gcode', timeoutMs = 180000 }) {
  if (!template || !template.includes('{input}') || !template.includes('{output}'))
    throw new Error('slicer command must contain {input} and {output}');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nameforge-'));
  try {
    const base = name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'part';
    const input = path.join(dir, name.replace(/[^\w.-]+/g, '_'));
    const output = path.join(dir, base + ext);
    fs.writeFileSync(input, data);
    const argv = splitCommand(template).map((a) =>
      a.replaceAll('{input}', input).replaceAll('{output}', output).replaceAll('{outdir}', dir),
    );
    const [cmd, ...args] = argv;
    const log = await new Promise((resolve, reject) => {
      const p = spawn(cmd, args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
      let buf = '';
      const add = (d) => {
        buf = (buf + d).slice(-4000);
      };
      p.stdout.on('data', add);
      p.stderr.on('data', add);
      const timer = setTimeout(() => {
        p.kill('SIGKILL');
        reject(new Error('slicer timed out'));
      }, timeoutMs);
      p.on('error', (e) => {
        clearTimeout(timer);
        reject(new Error(`cannot run slicer: ${e.message}`));
      });
      p.on('close', (code) => {
        clearTimeout(timer);
        code === 0 ? resolve(buf) : reject(new Error(`slicer exited with ${code}: ${buf.slice(-400)}`));
      });
    });
    if (!fs.existsSync(output)) throw new Error('slicer finished but produced no output file');
    return { data: fs.readFileSync(output), name: path.basename(output), log };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
