// Printers tab (talks to the local bridge) and the "Send to printer" dialog.
import { printerFor } from '../../core/printers.js';
import { to3MF } from '../../core/export.js';
import { t } from '../i18n.js';
import { state } from '../state.js';
import * as B from '../bridge.js';
import { $, esc, icon, toast } from './dom.js';
import { modal } from './modal.js';

export const isConnected = B.isConnected;
let studio = null; // injected to avoid a circular import: { selectedResult, partFileName }
export const wire = (s) => {
  studio = s;
};

const FIELDS = {
  moonraker: [
    ['host', 'IP / host', 'text'],
    ['port', 'Port (7125)', 'number'],
    ['apiKey', 'API key (if set)', 'password'],
  ],
  octoprint: [
    ['host', 'IP / host', 'text'],
    ['port', 'Port (80)', 'number'],
    ['apiKey', 'API key', 'password'],
  ],
  prusalink: [
    ['host', 'IP / host', 'text'],
    ['port', 'Port (80)', 'number'],
    ['apiKey', 'API key', 'password'],
  ],
  bambu: [
    ['host', 'IP / host', 'text'],
    ['serial', 'Serial number', 'text'],
    ['accessCode', 'LAN access code', 'password'],
  ],
};

export function mount(root) {
  const render = () => {
    const b = B.bridge;
    root.innerHTML = `<div class="grid2">
    <section class="panel"><h2>${esc(t('printers.bridge'))}</h2>
      <p class="muted">${esc(t('printers.why'))}</p>
      <pre style="background:var(--surface-2);padding:12px;border-radius:var(--r-sm);overflow:auto;direction:ltr;text-align:left;font-size:13px">npm run build && npm run bridge</pre>
      <div class="field"><label for="bUrl">${esc(t('printers.url'))}</label><input id="bUrl" type="text" dir="ltr" value="${esc(b.url)}"></div>
      <div class="field"><label for="bTok">${esc(t('printers.token'))}</label><input id="bTok" type="password" dir="ltr" value="${esc(b.token)}" autocomplete="off"></div>
      <div class="btnrow" style="margin-top:0"><button class="btn" type="button" id="bConn">${esc(b.connected ? t('printers.reconnect') : t('printers.connect'))}</button>${b.connected ? `<button class="btn sec" type="button" id="bDisc">${esc(t('printers.disconnect'))}</button>` : ''}</div>
      <p class="${b.connected ? '' : 'msg-err'}" role="status">${b.connected ? `<span class="badge good">${esc(t('printers.connected'))}</span>` : esc(b.error || t('printers.notConnected'))}</p></section>
    ${
      b.connected
        ? `<section class="panel"><h2>${esc(t('printers.mine'))}</h2><div class="list" id="pList">${b.printers.map((p) => `<div class="item"><div class="grow"><b dir="auto">${esc(p.name)}</b><br><span class="muted">${esc(p.type)} · ${esc(p.host)}${p.port ? ':' + p.port : ''}</span></div><button class="btn sm sec" type="button" data-test="${esc(p.id)}">${esc(t('printers.test'))}</button><button class="btn sm danger" type="button" data-rm="${esc(p.id)}" aria-label="Delete">✕</button></div>`).join('') || `<p class="muted">—</p>`}</div>
      <div class="btnrow"><button class="btn sec" type="button" id="pScan">${esc(t('printers.scan'))}</button></div><div id="found" class="list" style="margin-top:10px"></div></section>
    <section class="panel"><h2>${esc(t('printers.add'))}</h2>
      <div class="field"><label for="aType">${esc(t('printers.type'))}</label><select id="aType">${b.drivers.map((d) => `<option value="${d.type}">${esc(d.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="aName">${esc(t('printers.name'))}</label><input id="aName" type="text" placeholder="A1 mini"></div><div id="aFields"></div>
      <div class="btnrow" style="margin-top:0"><button class="btn" type="button" id="aAdd">${icon('plus')}${esc(t('printers.add'))}</button></div><p class="hint" id="aNote"></p></section>
    <section class="panel"><h2>${esc(t('printers.slicer'))}</h2><p class="muted">${esc(t('printers.slicerWhy'))}</p>
      <label class="check"><input type="checkbox" id="sOn" ${b.slicer.enabled ? 'checked' : ''}><span>${esc(t('printers.slicerOn'))}</span></label>
      <div class="field"><label for="sCmd">${esc(t('printers.slicerCmd'))}</label><textarea id="sCmd" dir="ltr" style="min-height:90px;font-family:ui-monospace,monospace;font-size:13px" placeholder='prusa-slicer --export-gcode --load config.ini --output {output} {input}'>${esc(b.slicer.command)}</textarea><div class="hint">{input} {output}</div></div>
      <div class="btnrow" style="margin-top:0"><button class="btn" type="button" id="sSave">${esc(t('common.ok'))}</button></div></section>`
        : ''
    }</div>`;
    const type = $('#aType', root);
    if (type) {
      const upd = () => {
        $('#aFields', root).innerHTML = FIELDS[type.value]
          .map(
            ([k, l, ty]) =>
              `<div class="field"><label for="a-${k}">${esc(l)}</label><input id="a-${k}" data-f="${k}" type="${ty}" dir="ltr" autocomplete="off"></div>`,
          )
          .join('');
        $('#aNote', root).textContent = type.value === 'bambu' ? t('printers.bambuNote') : '';
      };
      type.onchange = upd;
      upd();
    }
  };
  B.onBridge(() => {
    if (root.isConnected && !root.hidden) render();
  });
  root.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.id === 'bConn') {
        await B.connect($('#bUrl', root).value, $('#bTok', root).value);
        render();
      } else if (b.id === 'bDisc') {
        B.disconnect();
        render();
      } else if (b.dataset.test) {
        const r = await B.testPrinter(b.dataset.test);
        toast(r.ok ? `✓ ${r.detail || 'OK'}` : `✗ ${r.detail}`, 4000);
      } else if (b.dataset.rm) {
        if (confirm(t('printers.removeQ'))) {
          await B.removePrinter(b.dataset.rm);
          render();
        }
      } else if (b.id === 'aAdd') {
        const body = { type: $('#aType', root).value, name: $('#aName', root).value };
        $$f(root).forEach((i) => {
          if (i.value) body[i.dataset.f] = i.value;
        });
        await B.addPrinter(body);
        toast(t('printers.added'));
        render();
      } else if (b.id === 'pScan') {
        const { found } = await B.discover();
        $('#found', root).innerHTML =
          found
            .map(
              (d) =>
                `<div class="item"><div class="grow"><b>${esc(d.name || d.model || 'Bambu')}</b><br><span class="muted">${esc(d.host)} · ${esc(d.serial)}</span></div></div>`,
            )
            .join('') || `<p class="muted">${esc(t('printers.none'))}</p>`;
      } else if (b.id === 'sSave') {
        await B.setSlicer({ enabled: $('#sOn', root).checked, command: $('#sCmd', root).value });
        toast(t('pin.saved'));
      }
    } catch (err) {
      toast(err.message, 4500);
    }
  };
  render();
}
const $$f = (root) => [...root.querySelectorAll('#aFields [data-f]')];

/** Dialog: pick a printer, optionally start the print (always behind an explicit confirmation). */
export async function sendCurrent() {
  const r = studio?.selectedResult();
  if (!r) return;
  const b = B.bridge;
  if (!b.printers.length) {
    toast(t('printers.noneSaved'));
    return;
  }
  const html = `<div class="field"><label for="sp">${esc(t('order.printer'))}</label><select id="sp">${b.printers.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.type)})</option>`).join('')}</select></div>
    <label class="check"><input type="checkbox" id="sGo"><span>${esc(t('printers.startNow'))}</span></label>
    <label class="check" id="sSafeW" hidden><input type="checkbox" id="sSafe"><span>${esc(t('printers.clear'))}</span></label>
    <p class="hint">${esc(b.slicer.enabled ? t('printers.willSlice') : t('printers.noSlicer'))}</p>`;
  const el = modal({
    title: t('printers.send'),
    narrow: false,
    html,
    ok: t('printers.sendBtn'),
    validate: () => ($('#sGo')?.checked && !$('#sSafe')?.checked ? t('printers.confirmNeeded') : null),
  });
  document.addEventListener('change', function once(e) {
    if (e.target.id === 'sGo') $('#sSafeW').hidden = !e.target.checked;
    if (!document.querySelector('.modal')) document.removeEventListener('change', once);
  });
  const v = await el;
  if (!v) return;
  const printer = printerFor(state.settings),
    name = studio.partFileName();
  const bytes = to3MF(r.mesh.tris, { title: name, bedCenter: [printer.bed[0] / 2, printer.bed[1] / 2] });
  try {
    toast(t('printers.sending'));
    const res = await B.send(v.form.sp, name + '.3mf', bytes, { print: !!v.form.sGo });
    toast(
      `✓ ${res.printer}: ${res.steps.map((s) => s.step + (s.ok === false ? ' ✗' : ' ✓')).join(' → ')}${res.started ? ' · ' + t('printers.started') : ''}`,
      6000,
    );
  } catch (e) {
    toast(
      e.code === 'needs-slicing' || e.status === 422 ? e.message : t('printers.failed', { err: e.message }),
      8000,
    );
  }
}
