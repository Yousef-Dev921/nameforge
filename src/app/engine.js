// Generation engine: one Web Worker per slot so designs build in parallel and the UI never freezes.
// Falls back to the main thread when a browser refuses blob workers.
import { FONT_FILES } from 'FONTS';
import * as store from './storage.js';

const workerSrc = () => document.getElementById('worker-src').textContent;
let workerUrl = null;
const workers = new Map(); // slot -> Worker
const pending = new Map(); // id -> { resolve, reject, slot }
let seq = 0,
  broken = false,
  inline = null;
let userFonts = []; // [{ id, name, bytes, info }]

export const bundledFonts = () =>
  FONT_FILES.map((f) => ({
    id: f.id,
    name: f.name,
    fine: !!f.fine,
    copyright: f.copyright,
    license: f.license,
  }));
export const customFonts = () =>
  userFonts.map((f) => ({ id: f.id, name: f.name, info: f.info, custom: true }));
export const allFonts = () => [...bundledFonts(), ...customFonts()];
export const fontName = (id) => allFonts().find((f) => f.id === id)?.name || id;

function url() {
  return (workerUrl ??= URL.createObjectURL(new Blob([workerSrc()], { type: 'text/javascript' })));
}
const fail = (slot, msg) => {
  for (const [id, p] of pending)
    if (p.slot === slot) {
      pending.delete(id);
      p.reject(new Error(msg));
    }
};

function spawn(slot) {
  const w = new Worker(url(), { type: 'module' });
  w.ready = false;
  w.queue = [];
  w.onmessage = (e) => {
    if (e.data.ready) {
      w.ready = true;
      for (const f of userFonts) w.postMessage({ id: 0, type: 'font', font: { id: f.id, bytes: f.bytes } });
      w.queue.forEach((m) => w.postMessage(m));
      w.queue = [];
      return;
    }
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data.result);
  };
  w.onerror = (ev) => {
    fail(slot, 'Background engine failed to start' + (ev.message ? ': ' + ev.message : ''));
    workers.delete(slot);
  };
  workers.set(slot, w);
  return w;
}

async function inlineEngine() {
  if (!inline) inline = await import(/* @vite-ignore */ url());
  for (const f of userFonts) inline.registerFont(f.id, f.bytes);
  return inline;
}

function post(slot, type, payload) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject, slot });
    try {
      const w = workers.get(slot) || spawn(slot);
      const m = { id, type, ...payload };
      w.ready ? w.postMessage(m) : w.queue.push(m);
    } catch {
      pending.delete(id);
      reject(new Error('Background engine failed to start'));
    }
  });
}

/** Build one part. Resolves to the worker's result object, or null for empty text. */
export function generate(slot, args) {
  const run = () => (broken ? inlineEngine().then((m) => m.handle(args)) : post(slot, 'gen', { args }));
  return run().catch((err) => {
    if (!broken && /Background engine failed/.test(err.message)) {
      broken = true;
      console.warn('Web Worker unavailable; generating on the main thread');
      return inlineEngine().then((m) => m.handle(args));
    }
    throw err;
  });
}

// ---- user fonts ---------------------------------------------------------------------------------------
let fontSeq = 0;
/** Validate and register a font file. Returns { ok, id, name, info } */
export async function addFontFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = String.fromCharCode(...bytes.subarray(0, 4));
  if (!['\u0000\u0001\u0000\u0000', 'OTTO', 'true', 'ttcf'].includes(head))
    return { ok: false, reason: 'format' };
  const id = 'u' + ++fontSeq + '-' + store.newId();
  const reg = await (broken
    ? inlineEngine().then((m) => m.registerFont(id, bytes))
    : post('fonts', 'font', { font: { id, bytes } }));
  if (!reg.ok) return { ok: false, reason: 'parse' };
  const name = (reg.name || file.name.replace(/\.[^.]+$/, '')).slice(0, 60);
  const entry = { id, name, bytes, info: { latin: reg.hasLatin, arabic: reg.hasArabic } };
  userFonts.push(entry);
  for (const [slot, w] of workers)
    if (slot !== 'fonts')
      w.ready
        ? w.postMessage({ id: 0, type: 'font', font: { id, bytes } })
        : w.queue.push({ id: 0, type: 'font', font: { id, bytes } });
  await store.saveFont({ id, name, bytes });
  return { ok: true, id, name, info: entry.info };
}
export async function removeFont(id) {
  userFonts = userFonts.filter((f) => f.id !== id);
  await store.deleteFont(id);
}
export async function loadSavedFonts() {
  for (const f of await store.listFonts()) {
    const reg = await (
      broken
        ? inlineEngine().then((m) => m.registerFont(f.id, f.bytes))
        : post('fonts', 'font', { font: { id: f.id, bytes: f.bytes } })
    ).catch(() => ({ ok: false }));
    if (reg.ok)
      userFonts.push({
        id: f.id,
        name: f.name,
        bytes: f.bytes,
        info: { latin: reg.hasLatin, arabic: reg.hasArabic },
      });
  }
}
