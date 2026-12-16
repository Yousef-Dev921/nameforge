import { STYLES } from '../../core/products.js';
import { PRINTERS, NOZZLES, printerFor, nozzleByD } from '../../core/printers.js';
import { t } from '../i18n.js';
import { state, settingsChanged, resetSettings, emit } from '../state.js';
import * as store from '../storage.js';
import * as engine from '../engine.js';
import { $, esc, icon, saveBlob, toast, dateStr } from './dom.js';
import { setPin, removePin, pinSet } from './modal.js';

export function mount(root, { onGeometryChange, onMoney }) {
  const S = state.settings;
  const num = (k, label, step = 0.01) =>
    `<div class="field"><label for="s-${k}">${esc(t(label))}</label><input id="s-${k}" type="number" step="${step}" data-k="${k}" value="${S[k]}"></div>`;
  const p = printerFor(S);
  const L = nozzleByD(S.nozzle).layer;
  const recipe = [
    ['recipe.layer', t('recipe.layerV', { n: L.toFixed(2) })],
    ['recipe.first', t('recipe.firstV', { n: L.toFixed(2) })],
    ['recipe.walls', t('recipe.wallsV')],
    ['recipe.shells', t('recipe.shellsV')],
    ['recipe.infill', t('recipe.infillV')],
    ['recipe.seam', t('recipe.seamV')],
    ['recipe.material', t('recipe.materialV')],
    ['recipe.orient', t('recipe.orientV')],
  ];
  root.innerHTML = `<div class="grid2">
  <section class="panel"><h2>${esc(t('set.printer'))}</h2>
    <div class="field"><label for="s-printer">${esc(t('set.printerModel'))}</label><select id="s-printer" data-k="printer">${PRINTERS.map((x) => `<option value="${x.id}" ${x.id === S.printer ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <div class="hint">${esc(t('set.plate', { w: p.bed[0], h: p.bed[1] }))} ${esc(t('set.plateNote'))}</div></div>
    ${S.printer === 'custom' ? `<div class="row2" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label>W</label><input type="number" data-bed="0" value="${(S.customBed || [180, 180, 180])[0]}"></div><div class="field"><label>D</label><input type="number" data-bed="1" value="${(S.customBed || [180, 180, 180])[1]}"></div><div class="field"><label>H</label><input type="number" data-bed="2" value="${(S.customBed || [180, 180, 180])[2]}"></div></div>` : ''}
    <div class="field"><label for="s-nozzle">${esc(t('set.nozzle'))}</label><select id="s-nozzle" data-k="nozzle">${NOZZLES.map((x) => `<option value="${x.d}" ${x.d === S.nozzle ? 'selected' : ''}>${x.d} mm</option>`).join('')}</select><div class="hint">${esc(t('set.nozzleNote'))}</div></div>
    ${num('timeFactor', 'set.calib', 0.05)}${num('prepMinutes', 'set.prep', 0.5)}
    <div class="row2">${num('targetMin', 'set.tFrom', 1)}${num('targetMax', 'set.tTo', 1)}</div></section>
  <section class="panel"><h2>${esc(t('set.money'))}</h2>
    <div class="field"><label for="s-currency">${esc(t('set.currency'))}</label><input id="s-currency" type="text" data-t="currency" value="${esc(S.currency || 'SAR')}" maxlength="6"></div>
    <div class="row2">${num('filamentPerKg', 'set.filamentKg')}${num('density', 'set.density')}</div><div class="row2">${num('powerW', 'set.power', 1)}${num('kwhPrice', 'set.kwh')}</div>
    <div class="row2">${num('ringCost', 'set.ring')}${num('extrasCost', 'set.extras')}</div><div class="row2">${num('wearPerHour', 'set.wear')}${num('margin', 'set.margin', 10)}</div>
    <div class="row2">${num('roundStep', 'set.round', 0.5)}<div></div></div>
    <span class="lbl">${esc(t('set.minPrice'))}</span><div class="row2" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr))">${Object.values(
      STYLES,
    )
      .map(
        (s) =>
          `<div class="field"><label for="mp-${s.id}">${esc(t('product.' + s.product))} · ${esc(t('style.' + s.id))}</label><input id="mp-${s.id}" type="number" data-mp="${s.id}" value="${S.minPrice[s.id] ?? 0}"></div>`,
      )
      .join('')}</div></section>
  <section class="panel"><h2>${esc(t('set.colours'))}</h2><div id="colEd"></div><button class="btn sec" type="button" id="addCol">${esc(t('set.addColour'))}</button></section>
  <section class="panel"><h2>${esc(t('set.recipe'))}</h2><div class="kv">${recipe.map(([a, b]) => `<span>${esc(t(a))}</span><b>${esc(b)}</b>`).join('')}</div></section>
  <section class="panel"><h2>${esc(t('set.fonts'))}</h2><p class="muted">${esc(t('set.fontsIntro'))}</p><div class="list" id="fontList"></div>
    <div class="btnrow"><label class="btn sec" style="cursor:pointer">${icon('plus')}${esc(t('set.addFont'))}<input type="file" id="fontIn" accept=".ttf,.otf,.ttc,font/ttf,font/otf" hidden multiple></label></div></section>
  <section class="panel"><h2>${esc(t('set.lock'))}</h2><p class="muted">${esc(pinSet() ? t('set.lockOn') : t('set.lockOff'))}</p>
    <div class="btnrow" style="margin-top:0"><button class="btn" type="button" data-pin="set">${esc(pinSet() ? t('set.changePin') : t('set.setPin'))}</button>${pinSet() ? `<button class="btn sec" type="button" data-pin="remove">${esc(t('set.removePin'))}</button>` : ''}</div><p class="hint">${esc(t('set.lockNote'))}</p></section>
  <section class="panel"><h2>${esc(t('set.data'))}</h2><p class="muted">${esc(t('set.dataNote'))}</p><div id="usage" class="hint"></div>
    <div class="btnrow"><button class="btn sec" type="button" id="expAll">${icon('download')}${esc(t('set.exportAll'))}</button><label class="btn sec" style="cursor:pointer">${esc(t('orders.restore'))}<input type="file" id="impAll" accept=".json,application/json" hidden></label><button class="btn danger" type="button" id="resetS">${esc(t('set.reset'))}</button></div></section>
  </div>`;
  const colEd = () => {
    $('#colEd', root).innerHTML = state.settings.colors
      .map(
        (c, i) =>
          `<div class="row2" style="grid-template-columns:auto 1fr auto;margin-block-end:8px;align-items:center"><input type="color" value="${esc(c.hex)}" data-ci="${i}" data-f="hex" aria-label="${esc(c.name)}"><input type="text" value="${esc(c.name)}" data-ci="${i}" data-f="name" aria-label="Name"><button class="btn sm danger" type="button" data-cd="${i}" aria-label="Delete">✕</button></div>`,
      )
      .join('');
  };
  const fontList = () => {
    $('#fontList', root).innerHTML =
      engine
        .customFonts()
        .map(
          (f) =>
            `<div class="item"><div class="grow"><b dir="auto">${esc(f.name)}</b><br><span class="muted">${esc(t('set.fontCover', { c: [f.info?.latin && t('cover.latin'), f.info?.arabic && t('cover.arabic')].filter(Boolean).join(' + ') || t('cover.none') }))}</span></div><button class="btn sm danger" type="button" data-rmfont="${esc(f.id)}" aria-label="Delete">✕</button></div>`,
        )
        .join('') || `<p class="muted">—</p>`;
  };
  colEd();
  fontList();
  store.usage().then((u) => {
    const el = $('#usage', root);
    if (el && u.quota)
      el.textContent = `${(u.used / 1048576).toFixed(1)} MB / ${(u.quota / 1048576).toFixed(0)} MB`;
  });

  root.onchange = async (e) => {
    const el = e.target,
      k = el.dataset.k;
    if (k) {
      state.settings[k] = k === 'printer' ? el.value : parseFloat(el.value);
      settingsChanged();
      if (['printer', 'nozzle'].includes(k)) {
        mount(root, { onGeometryChange, onMoney });
      } else onMoney();
    } else if (el.dataset.bed != null) {
      const b = [...(state.settings.customBed || [180, 180, 180])];
      b[el.dataset.bed] = Math.max(20, parseFloat(el.value) || 180);
      state.settings.customBed = b;
      settingsChanged();
    } else if (el.dataset.t === 'currency') {
      state.settings.currency = el.value.trim() || 'SAR';
      settingsChanged();
      onMoney();
    } else if (el.dataset.mp) {
      state.settings.minPrice[el.dataset.mp] = parseFloat(el.value) || 0;
      settingsChanged();
      onMoney();
    } else if (el.dataset.ci != null) {
      state.settings.colors[el.dataset.ci][el.dataset.f] = el.value;
      settingsChanged();
    } else if (el.id === 'fontIn') {
      for (const f of el.files) {
        const r = await engine.addFontFile(f);
        toast(r.ok ? t('set.fontOk', { name: r.name }) : t('set.fontBad'));
      }
      el.value = '';
      fontList();
      emit('fonts');
    } else if (el.id === 'impAll') {
      try {
        const r = await store.importAll(await el.files[0].text());
        if (r.settings) {
          Object.assign(state.settings, r.settings);
          settingsChanged();
        }
        state.orders = await store.loadOrders();
        toast(t('orders.restored'));
        location.reload();
      } catch {
        toast(t('orders.badBackup'));
      }
    }
  };
  root.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pin === 'set') {
      if (await setPin()) mount(root, { onGeometryChange, onMoney });
    } else if (b.dataset.pin === 'remove') {
      if (await removePin()) mount(root, { onGeometryChange, onMoney });
    } else if (b.dataset.cd != null && state.settings.colors.length > 1) {
      state.settings.colors.splice(+b.dataset.cd, 1);
      if (!state.settings.colors.find((c) => c.id === state.job.color))
        state.job.color = state.settings.colors[0].id;
      settingsChanged();
      colEd();
    } else if (b.id === 'addCol') {
      state.settings.colors.push({ id: 'c' + Date.now(), name: t('set.newColour'), hex: '#888888' });
      settingsChanged();
      colEd();
    } else if (b.dataset.rmfont) {
      await engine.removeFont(b.dataset.rmfont);
      fontList();
      emit('fonts');
    } else if (b.id === 'expAll')
      saveBlob(
        `nameforge-backup-${dateStr()}.json`,
        await store.exportAll(state.settings),
        'application/json',
      );
    else if (b.id === 'resetS' && confirm(t('set.resetQ'))) {
      resetSettings();
      settingsChanged();
      location.reload();
    }
  };
}
