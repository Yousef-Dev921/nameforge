// Batch: many names -> many parts, packed onto build plates, exported as ZIP / plate 3MF.
import { PRODUCTS } from '../../core/products.js';
import { printerFor } from '../../core/printers.js';
import { toSTL, to3MF, to3MFParts, toZip } from '../../core/export.js';
import { arrange, bboxXY, translated } from '../../core/plate.js';
import { t, msg } from '../i18n.js';
import { state, currentStyle, fontFor, paramsFor, clone } from '../state.js';
import * as store from '../storage.js';
import * as engine from '../engine.js';
import { $, esc, icon, saveBlob, fileSlug, dateStr, toast } from './dom.js';

const POOL = 3;
let items = [],
  running = false;

export function mount(root) {
  root.innerHTML = `<div class="grid2"><section class="panel"><h2>${esc(t('batch.title'))}</h2>
    <p class="muted">${esc(t('batch.intro'))}</p>
    <div class="kv" id="bSummary" style="margin-block-end:14px"></div>
    <div class="field"><label for="bNames">${esc(t('batch.names'))}</label><textarea id="bNames" dir="auto" placeholder="${esc(t('batch.ph'))}" spellcheck="false"></textarea></div>
    <div class="btnrow"><button class="btn" type="button" id="bGo">${esc(t('batch.go'))}</button><button class="btn sec" type="button" id="bClear">${esc(t('batch.clear'))}</button></div></section>
    <section class="panel" aria-live="polite"><h2>${esc(t('batch.results'))}</h2><div id="bOut"><p class="muted">—</p></div></section></div>`;
  $('#bGo').onclick = run;
  $('#bClear').onclick = () => {
    items = [];
    $('#bNames').value = '';
    renderOut();
  };
  refresh();
}

export function refresh() {
  const s = currentStyle(),
    P = PRODUCTS[state.job.product];
  const el = $('#bSummary');
  if (!el) return;
  el.innerHTML = `<span>${esc(t('batch.design'))}</span><b>${esc(t('product.' + P.id))} · ${esc(t('style.' + s))}</b>
    <span>${esc(t('card.font'))}</span><b>${esc(engine.fontName(fontFor(s)))}</b><span>${esc(t('size.label'))}</span><b>${esc(t('size.' + state.job.size))}</b>
    <span>${esc(t('order.printer'))}</span><b>${esc(printerFor(state.settings).name)}</b>`;
}

const parseLines = () =>
  $('#bNames')
    .value.split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 200)
    .map((l) => {
      const [a, ...b] = l.split('|');
      return { text: a.trim(), text2: b.join('|').trim() };
    });

async function run() {
  if (running) return;
  const lines = parseLines();
  if (!lines.length) {
    toast(t('batch.none'));
    return;
  }
  running = true;
  $('#bGo').disabled = true;
  const style = currentStyle(),
    j = state.job;
  items = lines.map((l) => ({ ...l, status: 'wait' }));
  renderOut(0);
  let next = 0,
    done = 0;
  const worker = async (slot) => {
    while (next < items.length) {
      const i = next++;
      const it = items[i];
      try {
        const r = await engine.generate('batch' + slot, {
          text: it.text,
          text2: it.text2,
          fontId: fontFor(style),
          style,
          sizeKey: j.size,
          symbol: j.symbol,
          settings: state.settings,
          params: paramsFor(),
          tweaks: j.tweaks[style] || {},
          stripMarks: j.strip,
          autoThicken: j.thicken,
        });
        if (!r) it.status = 'fail';
        else if (r.empty) {
          it.status = 'fail';
          it.err = msg(r.warnings[0]);
        } else {
          it.r = r;
          it.status = r.warnings.length ? 'warn' : 'ok';
        }
      } catch (e) {
        it.status = 'fail';
        it.err = e.message;
      }
      done++;
      renderOut(done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(POOL, items.length) }, (_, s) => worker(s)));
  running = false;
  $('#bGo').disabled = false;
  renderOut(done);
}

function renderOut(done = 0) {
  const el = $('#bOut');
  if (!el) return;
  if (!items.length) {
    el.innerHTML = '<p class="muted">—</p>';
    return;
  }
  const ok = items.filter((i) => i.status === 'ok').length,
    warn = items.filter((i) => i.status === 'warn').length,
    fail = items.filter((i) => i.status === 'fail').length;
  const ready = items.filter((i) => i.r);
  const total = items.length;
  let plateInfo = '';
  if (!running && ready.length) {
    const p = printerFor(state.settings),
      bed = [p.bed[0], p.bed[1]];
    const { plates, tooBig } = arrange(
      ready.map((i) => bboxXY(i.r.mesh.tris)),
      bed,
    );
    plateInfo = `<p>${esc(t('batch.plateInfo', { parts: ready.length - tooBig.length, plates: plates.length, w: bed[0], h: bed[1] }))}</p>${tooBig.length ? `<p class="msgs"><span class="w">⚠ ${esc(t('batch.tooBig', { n: tooBig.length }))}</span></p>` : ''}`;
  }
  el.innerHTML = `${running ? `<p>${esc(t('batch.progress', { done, total }))}</p><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${(done / total) * 100}%"></i></div>` : `<p><b>${esc(t('batch.result', { ok, warn, fail }))}</b></p>`}
    <div class="list">${items.map((i) => `<div class="item"><div class="grow"><b dir="auto">${esc(i.text)}</b>${i.text2 ? ` <span class="muted" dir="auto">| ${esc(i.text2)}</span>` : ''}<br><span class="${i.status === 'fail' ? 'msg-err' : 'muted'}">${i.r ? `${i.r.meta.w.toFixed(0)}×${i.r.meta.h.toFixed(0)}×${i.r.meta.thickness.toFixed(1)} mm · ≈${i.r.est.minutes.toFixed(0)} min · ${i.r.est.grams.toFixed(1)} g${i.r.warnings.length ? ' · ⚠ ' + esc(i.r.warnings.map(msg).join(' ')) : ''}` : esc(i.err || (i.status === 'wait' ? '…' : ''))}</span></div></div>`).join('')}</div>
    ${plateInfo}
    <div class="btnrow">${ready.length && !running ? `<button class="btn" type="button" id="bZip">${icon('download')}${esc(t('batch.zip'))}</button><button class="btn" type="button" id="bPlates">${icon('download')}${esc(t('batch.plates'))}</button><button class="btn sec op" type="button" id="bOrders">${esc(t('batch.addOrders'))}</button>` : ''}</div>`;
  if ($('#bZip')) {
    $('#bZip').onclick = exportZip;
    $('#bPlates').onclick = exportPlates;
    $('#bOrders').onclick = addOrders;
  }
}

const base = (i, n) => `${String(n + 1).padStart(3, '0')}-${fileSlug(i.text)}-${currentStyle()}`;

function exportZip() {
  const p = printerFor(state.settings),
    files = {};
  items
    .filter((i) => i.r)
    .forEach((i, n) => {
      const b = base(i, n);
      files[b + '.stl'] = toSTL(i.r.mesh.tris, b);
      files[b + '.3mf'] = to3MF(i.r.mesh.tris, { title: b, bedCenter: [p.bed[0] / 2, p.bed[1] / 2] });
    });
  saveBlob(`nameforge-batch-${dateStr()}.zip`, toZip(files), 'application/zip');
}

function exportPlates() {
  const ready = items.filter((i) => i.r),
    p = printerFor(state.settings);
  const meshes = ready.map((i) => i.r.mesh.tris),
    boxes = meshes.map(bboxXY);
  const { plates } = arrange(boxes, [p.bed[0], p.bed[1]]);
  const files = {};
  plates.forEach((pl, n) => {
    const parts = pl.items.map((it) => {
      const bb = boxes[it.index];
      return {
        tris: translated(meshes[it.index], -bb.cx, -bb.cy),
        x: it.x,
        y: it.y,
        name: ready[it.index].text,
      };
    });
    files[`plate-${n + 1}.3mf`] = to3MFParts(parts, { title: `NameForge plate ${n + 1}` });
  });
  const names = Object.keys(files);
  if (names.length === 1) saveBlob(names[0], files[names[0]], 'model/3mf');
  else saveBlob(`nameforge-plates-${dateStr()}.zip`, toZip(files), 'application/zip');
}

async function addOrders() {
  const style = currentStyle(),
    c = state.settings.colors.find((x) => x.id === state.job.color) || state.settings.colors[0];
  let no = Math.max(0, ...state.orders.map((o) => o.no));
  for (const i of items.filter((x) => x.r)) {
    no++;
    state.orders.push({
      no,
      at: new Date().toISOString(),
      customer: '',
      text: i.text,
      text2: i.text2,
      product: state.job.product,
      style,
      font: fontFor(style),
      size: state.job.size,
      symbol: state.job.symbol,
      color: c.name,
      colorHex: c.hex,
      price: i.r.est.price,
      cost: i.r.est.cost,
      grams: i.r.est.grams,
      minutes: i.r.est.minutes,
      status: 'Pending',
      job: { ...clone(state.job), text: i.text, text2: i.text2 },
    });
  }
  await store.saveOrders(state.orders);
  toast(t('orders.saved', { no: String(no).padStart(3, '0') }));
}
