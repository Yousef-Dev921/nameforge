// Studio: product tabs, details panel, design cards, order/export panel, projects toolbar.
import { PRODUCTS, STYLES, resolveParams, targetMinutes } from '../../core/products.js';
import { SYMBOLS } from '../../core/symbols.js';
import { estimate, suggestPrice } from '../../core/estimate.js';
import { printerFor } from '../../core/printers.js';
import { toSTL, to3MF } from '../../core/export.js';
import { t, msg, onLang } from '../i18n.js';
import {
  state,
  setJob,
  subscribe,
  currentStyle,
  stylesOfProduct,
  fontFor,
  paramsFor,
  undo,
  redo,
  canUndo,
  canRedo,
  clone,
  replaceJob,
  autosaveInfo,
} from '../state.js';
import * as store from '../storage.js';
import * as engine from '../engine.js';
import { Viewer } from '../viewer.js';
import { $, esc, icon, money, mins, toast, saveBlob, thumbnail, fileSlug } from './dom.js';
import { modal } from './modal.js';
import * as printers from './printers.js';

const MAX_TEXT = 30;
const SLOTS = 4;
const cards = []; // { el, viewer, style, key, result, timer, req }
const cache = new Map(); // geometry key -> result (small LRU)
let optCache = { key: '', list: [] },
  optPending = '';

export const selectedResult = () => cards.find((c) => c.style === currentStyle())?.result || null;
export const selectedCard = () => cards.find((c) => c.style === currentStyle());
export const colorOf = () =>
  state.settings.colors.find((c) => c.id === state.job.color) || state.settings.colors[0];

// ----------------------------------------------------------------------------------------------- build
export function mount(root) {
  root.innerHTML = `
  <div class="tabs" role="tablist" id="productTabs" aria-label="${esc(t('nav.studio'))}"></div>
  <div class="studio">
    <div class="stack">
      <section class="panel" aria-labelledby="det-h">
        <h2 id="det-h">${esc(t('details'))}</h2>
        <div class="field"><label for="txt" id="txt-l"></label>
          <input id="txt" class="text-in" dir="auto" maxlength="${MAX_TEXT}" autocomplete="off" spellcheck="false" enterkeyhint="done">
          <div class="hint"><span id="cnt" aria-live="off"></span><span id="txt-hint"></span></div></div>
        <div class="field"><label for="txt2" id="txt2-l"></label>
          <input id="txt2" type="text" dir="auto" maxlength="${MAX_TEXT}" autocomplete="off" spellcheck="false"></div>
        <div class="field"><span class="lbl" id="size-l"></span><div class="chips" id="sizeChips" role="group" aria-labelledby="size-l"></div><div class="hint" id="sizeHint"></div></div>
        <div class="field"><span class="lbl" id="sym-l"></span><div class="chips" id="symChips" role="group" aria-labelledby="sym-l"></div></div>
        <div class="field"><span class="lbl" id="col-l"></span><div class="swatches" id="swatches" role="group" aria-labelledby="col-l"></div><div class="hint" id="colName"></div></div>
        <div class="op"><label class="check"><input type="checkbox" id="optStrip"><span id="optStripT"></span></label>
        <label class="check"><input type="checkbox" id="optThick"><span id="optThickT"></span></label></div>
      </section>
      <details class="panel op" id="adv"><summary><span id="advT"></span></summary><div class="body" id="advBody"></div></details>
    </div>
    <section aria-label="Designs">
      <div class="toolbar" id="toolbar"></div>
      <div class="cards" id="cards"></div>
      <div class="order panel" id="orderPanel" aria-live="polite"></div>
    </section>
  </div>`;

  for (let i = 0; i < SLOTS; i++) {
    const el = document.createElement('article');
    el.className = 'card';
    el.dataset.slot = i;
    el.innerHTML = `<div class="card-h"><h3></h3><span class="meta"></span></div><div class="blurb"></div>
      <div class="viewer" tabindex="0" role="img"><div class="busy"></div></div>
      <div class="card-b"><div class="op"><label class="sr"></label><select class="fontSel compact" style="width:100%"></select></div>
      <div class="stats"></div><div class="msgs"></div><button class="btn pick" type="button"></button></div>`;
    $('#cards').appendChild(el);
    const viewer = new Viewer($('.viewer', el));
    cards.push({ el, viewer, style: null, key: '', result: null, timer: 0, req: 0 });
  }
  bind();
  subscribe((why) => {
    if (why === 'job') onJobChanged();
    if (why === 'saved' || why === 'saveFailed') renderToolbar();
    if (why === 'settings') onSettings();
  });
  onLang(() => {
    rebuildStatic();
    renderAll();
  });
  rebuildStatic();
  renderAll();
  scheduleAll(true);
}

// ----------------------------------------------------------------------------------------------- bind
function bind() {
  $('#productTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-product]');
    if (b) setJob({ product: b.dataset.product, priceOverride: null });
  });
  $('#productTabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const ids = Object.keys(PRODUCTS),
      i = ids.indexOf(state.job.product),
      dir = (document.documentElement.dir === 'rtl' ? -1 : 1) * (e.key === 'ArrowRight' ? 1 : -1);
    const next = ids[(i - dir + ids.length) % ids.length];
    setJob({ product: next });
    requestAnimationFrame(() => $(`[data-product=${next}]`)?.focus());
  });
  $('#txt').addEventListener('input', (e) =>
    setJob({ text: e.target.value, tweaks: {}, priceOverride: null }, { key: 'text' }),
  );
  $('#txt2').addEventListener('input', (e) =>
    setJob({ text2: e.target.value, tweaks: {} }, { key: 'text2' }),
  );
  $('#sizeChips').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k) setJob({ size: k, tweaks: {} });
  });
  $('#symChips').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k) setJob({ symbol: k });
  });
  $('#swatches').addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k) setJob({ color: k }, { history: false });
  });
  $('#optStrip').addEventListener('change', (e) => setJob({ strip: e.target.checked }));
  $('#optThick').addEventListener('change', (e) => setJob({ thicken: e.target.checked }));
  $('#advBody').addEventListener('change', onAdvChange);
  $('#advBody').addEventListener('click', (e) => {
    if (e.target.closest('[data-reset]')) {
      const params = { ...state.job.params };
      delete params[state.job.product];
      setJob({ params, tweaks: {} });
    }
  });
  $('#cards').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    const c = cards[+card.dataset.slot];
    if (e.target.closest('.pick') && c.style)
      setJob(
        { selected: { ...state.job.selected, [state.job.product]: c.style }, priceOverride: null },
        { history: false },
      );
  });
  $('#cards').addEventListener('change', (e) => {
    if (!e.target.classList.contains('fontSel')) return;
    const c = cards[+e.target.closest('.card').dataset.slot];
    setJob({
      fonts: { ...state.job.fonts, [c.style]: e.target.value },
      tweaks: { ...state.job.tweaks, [c.style]: undefined },
    });
  });
  $('#cards').addEventListener('dblclick', (e) => {
    const card = e.target.closest('.viewer')?.closest('.card');
    if (card) cards[+card.dataset.slot].viewer.resetView();
  });
  $('#cards').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('viewer')) {
      e.preventDefault();
      cards[+e.target.closest('.card').dataset.slot].viewer.resetView();
    }
  });
  $('#toolbar').addEventListener('click', onToolbar);
  document.addEventListener('keydown', (e) => {
    if (state.tab !== 'studio' || e.target.closest('input,textarea,select,[contenteditable]')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  });
  $('#orderPanel').addEventListener('click', onOrderClick);
  $('#orderPanel').addEventListener('change', onOrderChange);
  $('#orderPanel').addEventListener('input', (e) => {
    if (e.target.id === 'custIn') state.job.customer = e.target.value;
  });
}

function onAdvChange(e) {
  const el = e.target,
    key = el.dataset.p;
  if (!key) return;
  const product = state.job.product,
    def = PRODUCTS[product].params.find((p) => p.key === key);
  let v = def.type === 'bool' ? el.checked : parseFloat(el.value);
  if (def.type !== 'bool') {
    if (Number.isNaN(v)) v = def.def;
    v = Math.min(def.max, Math.max(def.min, v));
    el.value = v;
  }
  setJob(
    { params: { ...state.job.params, [product]: { ...paramsFor(product), [key]: v } }, tweaks: {} },
    { key: 'p:' + key },
  );
}

// ----------------------------------------------------------------------------------------------- render
function rebuildStatic() {
  $('#size-l').textContent = t('size.label');
  $('#sym-l').textContent = t('symbol.label');
  $('#col-l').textContent = t('color.label');
  $('#optStripT').textContent = t('opt.strip');
  $('#optThickT').textContent = t('opt.thicken');
  $('#advT').textContent = t('adv.title');
  $('#txt').placeholder = t('text.ph');
  $('#txt').setAttribute('aria-label', t('text.label'));
  $('#txt2').placeholder = t('text2.ph');
  $('#txt-l').textContent = t('text.label');
  $('#txt-hint').textContent = t('text.hint');
  $('#txt2-l').textContent = t('text2.label');
  $('#det-h').textContent = t('details');
  $('#skip').textContent = t('skip');
  for (const c of cards) $('label.sr', c.el).textContent = t('card.font');
}

export function renderAll() {
  renderTabs();
  renderControls();
  renderCardsMeta();
  renderToolbar();
  renderOrderPanel();
}

function renderTabs() {
  $('#productTabs').innerHTML = Object.values(PRODUCTS)
    .map(
      (p) =>
        `<button class="tab" role="tab" type="button" data-product="${p.id}" aria-selected="${state.job.product === p.id}" tabindex="${state.job.product === p.id ? 0 : -1}">${esc(t('product.' + p.id))}</button>`,
    )
    .join('');
}

function renderControls() {
  const j = state.job,
    P = PRODUCTS[j.product];
  const txt = $('#txt'),
    txt2 = $('#txt2');
  if (document.activeElement !== txt && txt.value !== j.text) txt.value = j.text;
  if (document.activeElement !== txt2 && txt2.value !== j.text2) txt2.value = j.text2;
  $('#cnt').textContent = t('text.count', { n: [...j.text].length, max: MAX_TEXT });
  $('#sizeChips').innerHTML = Object.keys(P.sizes)
    .map(
      (k) =>
        `<button class="chip" type="button" data-k="${k}" aria-pressed="${j.size === k}">${esc(t('size.' + k))}</button>`,
    )
    .join('');
  const sz = P.sizes[j.size] || P.sizes.M;
  $('#sizeHint').textContent = t('size.hint', { w: sz.maxW, h: sz.maxH });
  $('#symChips').innerHTML = SYMBOLS.map(
    (s) =>
      `<button class="chip" type="button" data-k="${s.id}" aria-pressed="${j.symbol === s.id}">${esc(t('symbol.' + s.id))}</button>`,
  ).join('');
  $('#swatches').innerHTML = state.settings.colors
    .map(
      (c) =>
        `<button class="sw" type="button" data-k="${esc(c.id)}" aria-pressed="${j.color === c.id}" aria-label="${esc(c.name)}" title="${esc(c.name)}" style="background:${esc(c.hex)}"></button>`,
    )
    .join('');
  $('#colName').textContent = t('color.note', { name: colorOf().name });
  $('#optStrip').checked = j.strip;
  $('#optThick').checked = j.thicken;
  const cur = resolveParams(j.product, paramsFor());
  $('#advBody').innerHTML = `<div class="row2">${P.params
    .map((p) =>
      p.type === 'bool'
        ? `<label class="check" style="grid-column:1/-1"><input type="checkbox" data-p="${p.key}" ${cur[p.key] ? 'checked' : ''}><span>${esc(t('param.' + p.key))}</span></label>`
        : `<div class="field"><label for="p-${p.key}">${esc(t('param.' + p.key))} (${esc(p.unit)})</label><input id="p-${p.key}" data-p="${p.key}" type="number" min="${p.min}" max="${p.max}" step="${p.step}" value="${cur[p.key]}"></div>`,
    )
    .join('')}</div>
    <p class="hint">${esc(t('adv.hint'))}</p><button class="btn sec sm" type="button" data-reset>${esc(t('adv.reset'))}</button>`;
}

function fontOptions(style) {
  const rec = STYLES[style].fonts,
    all = engine.allFonts();
  const label = (f) => esc(f.name + (f.fine ? ` (${t('font.fine')})` : ''));
  const sel = fontFor(style);
  const opt = (f) => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${label(f)}</option>`;
  const recFonts = rec.map((id) => all.find((f) => f.id === id)).filter(Boolean);
  const others = all.filter((f) => !rec.includes(f.id) && !f.custom),
    mine = all.filter((f) => f.custom);
  return `<optgroup label="${esc(t('fonts.recommended'))}">${recFonts.map(opt).join('')}</optgroup><optgroup label="${esc(t('fonts.other'))}">${others.map(opt).join('')}</optgroup>${mine.length ? `<optgroup label="${esc(t('fonts.mine'))}">${mine.map(opt).join('')}</optgroup>` : ''}`;
}

function renderCardsMeta() {
  const styles = stylesOfProduct();
  $('#cards').className = 'cards' + (styles.length === 3 ? ' three' : '');
  cards.forEach((c, i) => {
    const s = styles[i];
    c.el.hidden = !s;
    if (!s) {
      c.style = null;
      return;
    }
    if (c.style !== s) {
      c.style = s;
      c.key = '';
      c.result = null;
    }
    $('h3', c.el).textContent = t('style.' + s);
    $('.blurb', c.el).textContent = t('style.' + s + '.d');
    $('.viewer', c.el).setAttribute('aria-label', t('style.' + s));
    $('.fontSel', c.el).innerHTML = fontOptions(s);
  });
  updateCards();
}

export function updateCards() {
  cards.forEach((c) => c.style && updateCard(c));
}

function updateCard(c) {
  const r = c.result,
    el = c.el;
  const busy = $('.busy', el),
    j = state.job;
  el.dataset.sel = String(c.style === currentStyle());
  el.setAttribute('aria-busy', String(!!c.loading));
  const pick = $('.pick', el);
  pick.textContent = c.style === currentStyle() ? t('card.selected') : t('card.choose');
  pick.className = 'btn pick' + (c.style === currentStyle() ? '' : ' sec');
  pick.setAttribute('aria-pressed', String(c.style === currentStyle()));
  const ok = r && !r.error && !r.empty;
  busy.style.display = ok ? 'none' : 'grid';
  busy.textContent = !j.text.trim()
    ? t('card.empty')
    : r?.error
      ? t('card.failed', { err: r.error })
      : r?.empty
        ? msg(r.warnings[0])
        : t('card.generating');
  if (!ok) {
    $('.stats', el).innerHTML = '';
    $('.msgs', el).innerHTML = '';
    $('.meta', el).innerHTML = '';
    return;
  }
  const m = r.meta,
    e = r.est,
    good = e.minutes <= targetMinutes(c.style, state.settings);
  $('.meta', el).innerHTML = `<span class="badge ${good ? 'good' : 'warn'}">≈ ${mins(e.minutes)}</span>`;
  $('.stats', el).innerHTML = `
    <div><span>${esc(t('card.size'))}</span><b>${m.w.toFixed(0)} × ${m.h.toFixed(0)} mm</b></div>
    <div><span>${esc(t('card.thickness'))}</span><b>${m.thickness.toFixed(1)} mm</b></div>
    <div><span>${esc(t('card.filament'))}</span><b>${e.grams.toFixed(1)} g</b></div>
    <div><span>${esc(t('card.letters'))}</span><b>${esc(t('card.mmTall', { n: (m.letterH ?? m.inkH).toFixed(1) }))}</b></div>
    <div class="op"><span>${esc(t('card.cost'))}</span><b>${money(e.cost)}</b></div>
    <div><span>${esc(t('card.price'))}</span><b>${money(c.style === currentStyle() && j.priceOverride != null ? j.priceOverride : e.price)}</b></div>`;
  $('.msgs', el).innerHTML =
    r.warnings.map((w) => `<div class="w">⚠ ${esc(msg(w))}</div>`).join('') +
    (state.mode === 'operator' ? r.info.map((w) => `<div class="i">• ${esc(msg(w))}</div>`).join('') : '');
}

// ----------------------------------------------------------------------------------------------- generation
function argsFor(style, tweaks) {
  const j = state.job,
    s = state.settings;
  return {
    text: j.text.trim(),
    text2: j.text2.trim(),
    fontId: fontFor(style),
    style,
    sizeKey: j.size,
    symbol: j.symbol,
    settings: s,
    params: paramsFor(PRODUCTS[STYLES[style].product].id),
    tweaks: tweaks ?? (j.tweaks[style] || {}),
    stripMarks: j.strip,
    autoThicken: j.thicken,
  };
}
// only inputs that change geometry/estimates belong in the cache key
const geoKey = (a) =>
  JSON.stringify([
    a.text,
    a.text2,
    a.fontId,
    a.style,
    a.sizeKey,
    a.symbol,
    a.params,
    a.tweaks,
    a.stripMarks,
    a.autoThicken,
    a.settings.printer,
    a.settings.nozzle,
    a.settings.timeFactor,
    a.settings.density,
    a.settings.solidFactor,
    a.settings.filamentPerKg,
    a.settings.powerW,
    a.settings.kwhPrice,
    a.settings.ringCost,
    a.settings.extrasCost,
    a.settings.wearPerHour,
    a.settings.margin,
    a.settings.roundStep,
    a.settings.minPrice,
  ]);

function scheduleAll(immediate = false) {
  cards.forEach((c, i) => c.style && schedule(c, i, immediate));
}
function schedule(c, i = 0, immediate = false) {
  const args = argsFor(c.style);
  const key = geoKey(args);
  if (key === c.key && c.result) {
    updateCard(c);
    return;
  }
  c.key = key;
  if (!args.text) {
    c.result = null;
    c.loading = false;
    updateCard(c);
    return;
  }
  if (cache.has(key)) {
    c.result = cache.get(key);
    c.loading = false;
    finishCard(c);
    return;
  }
  clearTimeout(c.timer);
  c.loading = true;
  updateCard(c);
  const mine = ++c.req;
  c.timer = setTimeout(
    () => {
      engine
        .generate(i, args)
        .then(
          (r) => r,
          (err) => {
            console.error(err);
            return { error: err.message };
          },
        )
        .then((r) => {
          if (mine !== c.req || key !== c.key) return;
          if (r && !r.error) {
            cache.set(key, r);
            if (cache.size > 24) cache.delete(cache.keys().next().value);
          }
          c.result = r;
          c.loading = false;
          finishCard(c);
        });
    },
    immediate ? 0 : 220 + i * 40,
  );
}
function finishCard(c) {
  if (c.result && c.result.mesh) {
    c.viewer.setColor(colorOf().hex);
    c.viewer.setMesh(c.result.mesh.tris);
  }
  updateCard(c);
  if (c.style === currentStyle()) renderOrderPanel();
}

function onJobChanged() {
  renderTabs();
  renderControls();
  const styles = stylesOfProduct();
  if (cards.some((c, i) => c.style !== (styles[i] || null))) renderCardsMeta();
  else cards.forEach((c) => c.style && ($('.fontSel', c.el).value = fontFor(c.style)));
  cards.forEach((c) => c.viewer.setColor(colorOf().hex));
  scheduleAll();
  updateCards();
  renderToolbar();
  renderOrderPanel();
}

function onSettings() {
  cards.forEach((c) => c.viewer.setColor(colorOf().hex));
  renderControls();
  scheduleAll();
  updateCards();
  renderOrderPanel();
}

// ----------------------------------------------------------------------------------------------- toolbar / projects
function renderToolbar() {
  const a = autosaveInfo();
  $('#toolbar').innerHTML = `
    <button class="btn sec sm" type="button" data-act="undo" ${canUndo() ? '' : 'disabled'} aria-label="Undo" title="Ctrl/⌘ + Z">${icon('undo')}</button>
    <button class="btn sec sm" type="button" data-act="redo" ${canRedo() ? '' : 'disabled'} aria-label="Redo" title="Ctrl/⌘ + Shift + Z">${icon('redo')}</button>
    <button class="btn sec sm" type="button" data-act="save">${icon('save')}<span>${esc(t('proj.save'))}</span></button>
    <button class="btn sec sm" type="button" data-act="library">${icon('folder')}<span>${esc(t('proj.library'))}</span></button>
    <span class="grow"></span><span class="saved" role="status">${a.at ? esc(t('proj.autosaved', { time: new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })) : ''}</span>`;
}

async function onToolbar(e) {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'undo') undo();
  else if (act === 'redo') redo();
  else if (act === 'save') saveCurrent();
  else if (act === 'library') openLibrary();
}

async function saveCurrent() {
  const name = await modal({
    title: t('proj.saveTitle'),
    text: t('proj.saveText'),
    fields: [{ ph: t('proj.name'), type: 'text', pin: false }],
    ok: t('proj.save'),
    allowEmpty: true,
  });
  if (!name) return;
  const c = selectedCard();
  const id = await store.saveProject(clone(state.job), {
    name: name[0] || state.job.text || 'Untitled',
    thumb: c ? thumbnail(c.viewer.renderer.domElement) : '',
  });
  toast(t('proj.saved'));
  return id;
}

export async function openLibrary() {
  const list = await store.listProjects();
  const el = document.createElement('div');
  el.className = 'modal';
  el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="lib-h" style="inline-size:min(900px,100%)"><h2 id="lib-h">${esc(t('proj.library'))}</h2>
    ${
      list.length
        ? `<div class="proj-grid">${list
            .map(
              (
                p,
              ) => `<div class="proj"><img alt="" src="${esc(p.thumb || '')}"><div class="pb"><b dir="auto">${esc(p.name)}</b>
      <span class="muted">${esc(t('product.' + p.product))} · ${new Date(p.updated).toLocaleDateString()}</span>
      <div class="btnrow" style="margin:0"><button class="btn sm" data-open="${esc(p.id)}">${esc(t('proj.open'))}</button><button class="btn sm danger" data-del="${esc(p.id)}" aria-label="${esc(t('proj.delete'))}">${icon('trash')}</button></div></div></div>`,
            )
            .join('')}</div>`
        : `<p>${esc(t('proj.empty'))}</p>`
    }
    <div class="btnrow"><button class="btn sec" data-close>${esc(t('common.cancel'))}</button></div></div>`;
  document.body.appendChild(el);
  const close = () => {
    el.remove();
    document.removeEventListener('keydown', esc_, true);
  };
  const esc_ = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', esc_, true);
  el.querySelector('[data-close]').focus();
  el.addEventListener('click', async (ev) => {
    if (ev.target === el || ev.target.closest('[data-close]')) return close();
    const open = ev.target.closest('[data-open]')?.dataset.open,
      del = ev.target.closest('[data-del]')?.dataset.del;
    if (open) {
      const p = await store.loadProject(open);
      if (p) {
        replaceJob(p.doc);
        close();
        toast(t('proj.opened'));
      }
    }
    if (del && confirm(t('proj.deleteQ'))) {
      await store.deleteProject(del);
      close();
      openLibrary();
    }
  });
}

// ----------------------------------------------------------------------------------------------- order panel
const priceOf = () => {
  const r = selectedResult();
  return r ? (state.job.priceOverride ?? r.est.price) : 0;
};

export function renderOrderPanel() {
  const el = $('#orderPanel'),
    r = selectedResult(),
    j = state.job;
  if (!r || r.error || r.empty) {
    el.innerHTML = `<div style="grid-column:1/-1;color:var(--muted)">${esc(t('order.pickPrompt'))}</div>`;
    return;
  }
  const price = priceOf(),
    e = r.est,
    profit = price - e.cost,
    printer = printerFor(state.settings);
  const total = e.minutes + (state.settings.prepMinutes || 0),
    style = currentStyle();
  const canSend = printers.isConnected();
  el.innerHTML = `
  <div>
    <h3>${esc(t('style.' + style))} · <span class="dot" style="background:${esc(colorOf().hex)}"></span>${esc(colorOf().name)}</h3>
    <div class="price-big">${money(price)}</div>
    <div class="op" style="margin-top:10px"><div class="field"><label for="priceIn">${esc(t('order.price'))}</label>
      <div class="row2"><input type="number" id="priceIn" min="0" step="0.5" value="${price}"><button class="btn sec" type="button" id="priceReset">${esc(t('order.useSuggested', { price: money(e.price) }))}</button></div></div></div>
    <div class="field"><label for="custIn">${esc(t('order.customer'))}</label><input type="text" id="custIn" value="${esc(j.customer)}" placeholder="${esc(t('order.customerPh'))}"></div>
  </div>
  <div class="op"><h3>${esc(t('order.cost'))}</h3><div class="kv">
    <span>${esc(t('order.filament'))}</span><b>${e.grams.toFixed(1)} g · ${money(e.material)}</b>
    <span>${esc(t('order.electricity'))}</span><b>${money(e.electricity)}</b>
    <span>${esc(t('order.wear'))}</span><b>${money(e.wear)}</b>
    <span>${esc(t('order.extras'))}</span><b>${money(state.settings.ringCost + state.settings.extrasCost)}</b>
    <span>${esc(t('order.total'))}</span><b>${money(e.cost)}</b>
    <span>${esc(t('order.profit'))}</span><b style="color:var(--good)">${money(profit)} (${(e.cost ? (profit / e.cost) * 100 : 0).toFixed(0)}%)</b>
    <span>${esc(t('order.time'))}</span><b>≈ ${mins(e.minutes)} <small class="muted">(${esc(t('order.prep', { n: state.settings.prepMinutes, t: mins(total) }))})</small></b>
    <span>${esc(t('order.target'))}</span><b>≤ ${Math.round(targetMinutes(style, state.settings))} min</b></div><div id="optBox"></div></div>
  <div><h3>${esc(t('order.send'))}</h3><div class="kv">
    <span>${esc(t('order.printer'))}</span><b>${esc(printer.name)}</b><span>${esc(t('order.nozzle'))}</span><b>${state.settings.nozzle} mm</b>
    <span>${esc(t('order.layer'))}</span><b>${r.meta.layer} mm × ${r.meta.layers}</b>
    <span>${esc(t('order.object'))}</span><b>${r.meta.w.toFixed(1)} × ${r.meta.h.toFixed(1)} × ${r.meta.thickness.toFixed(1)} mm</b></div>
    <div class="btnrow op"><button class="btn" type="button" id="dl3mf">${icon('download')}${esc(t('order.dl3mf'))}</button><button class="btn sec" type="button" id="dlstl">${esc(t('order.dlstl'))}</button>
    ${canSend ? `<button class="btn sec" type="button" id="sendPrinter">${icon('printer')}${esc(t('printers.send'))}</button>` : ''}</div>
    <div class="btnrow op"><button class="btn" type="button" id="saveOrder">${esc(t('order.save'))}</button></div>
    <p class="hint" style="margin-top:10px">${esc(t('order.note'))}</p>
    ${state.mode === 'customer' ? `<p class="muted">${esc(t('order.customerNote'))}</p>` : ''}</div>`;
  renderOptimizer();
}

function onOrderChange(e) {
  if (e.target.id === 'priceIn') {
    setJob({ priceOverride: Math.max(0, parseFloat(e.target.value) || 0) }, { history: false });
  }
}
function onOrderClick(e) {
  const id = e.target.closest('button')?.id;
  if (id === 'priceReset') setJob({ priceOverride: null }, { history: false });
  else if (id === 'dl3mf') download('3mf');
  else if (id === 'dlstl') download('stl');
  else if (id === 'saveOrder') saveOrder();
  else if (id === 'sendPrinter') printers.sendCurrent();
}

export function partFileName(no) {
  return `${PRODUCTS[STYLES[currentStyle()].product].id}${no ? '-' + String(no).padStart(3, '0') : ''}-${currentStyle()}-${fileSlug(state.job.text)}`;
}
export function download(kind, no) {
  const r = selectedResult();
  if (!r) return;
  const printer = printerFor(state.settings),
    base = partFileName(no);
  if (kind === 'stl') saveBlob(base + '.stl', toSTL(r.mesh.tris, base), 'model/stl');
  else
    saveBlob(
      base + '.3mf',
      to3MF(r.mesh.tris, { title: base, bedCenter: [printer.bed[0] / 2, printer.bed[1] / 2] }),
      'model/3mf',
    );
}

export async function saveOrder() {
  const r = selectedResult();
  if (!r) return;
  const no = Math.max(0, ...state.orders.map((o) => o.no)) + 1,
    style = currentStyle(),
    c = colorOf();
  const o = {
    no,
    at: new Date().toISOString(),
    customer: state.job.customer.trim(),
    text: state.job.text.trim(),
    text2: state.job.text2.trim(),
    product: state.job.product,
    style,
    font: fontFor(style),
    size: state.job.size,
    symbol: state.job.symbol,
    color: c.name,
    colorHex: c.hex,
    price: priceOf(),
    cost: r.est.cost,
    grams: r.est.grams,
    minutes: r.est.minutes,
    status: 'Pending',
    job: clone(state.job),
  };
  state.orders.push(o);
  try {
    await store.saveOrders(state.orders);
  } catch {
    toast(t('store.failed'));
  }
  download('3mf', no);
  setTimeout(() => download('stl', no), 400);
  toast(t('orders.saved', { no: String(no).padStart(3, '0') }));
  setJob({ customer: '' }, { history: false });
}

// ---- optimizer (speed-up suggestions the operator approves) ---------------------------------------------------
function renderOptimizer() {
  const box = $('#optBox');
  if (!box) return;
  const r = selectedResult(),
    style = currentStyle(),
    j = state.job;
  const budget = Math.round(targetMinutes(style, state.settings));
  if (r.est.minutes <= budget) {
    box.innerHTML = `<div class="hint" style="margin-top:12px"><span class="badge good">${esc(t('order.within', { n: budget }))}</span></div>`;
    return;
  }
  const a = argsFor(style);
  const key = geoKey(a);
  if (optCache.key !== key) {
    box.innerHTML = `<div class="hint" style="margin-top:12px">${esc(t('order.seeking'))}</div>`;
    if (optPending === key) return;
    optPending = key;
    const base = a.tweaks || {};
    const specs = [
      { label: t('opt.dropDecor'), tweaks: { decor: false }, note: t('opt.dropDecor.n') },
      { label: t('opt.thinBase'), tweaks: { baseT: 1.6 }, note: t('opt.thinBase.n') },
      { label: t('opt.lowText'), tweaks: { textH: 0.8 }, note: t('opt.lowText.n') },
      { label: t('opt.both'), tweaks: { decor: false, baseT: 1.6, textH: 1.0 }, note: t('opt.both.n') },
    ];
    const smaller = { L: 'M', M: 'S' }[j.size];
    if (smaller && !base.size)
      specs.push({
        label: t('opt.smaller', { size: t('size.' + smaller) }),
        tweaks: { size: smaller },
        note: t('opt.smaller.n'),
      });
    Promise.all(
      specs.map((sp) => engine.generate('opt', argsFor(style, { ...base, ...sp.tweaks })).catch(() => null)),
    ).then((res) => {
      const list = specs
        .map((sp, i) => ({ ...sp, x: res[i] }))
        .filter((c) => c.x && !c.x.empty && c.x.est.minutes < r.est.minutes - 0.2);
      optCache = { key, list };
      if (optPending === key) optPending = '';
      if ($('#optBox')) renderOptimizer();
    });
    return;
  }
  const list = optCache.list;
  box.innerHTML =
    `<h3 style="margin-top:14px">${esc(t('order.faster'))}</h3>` +
    (list.length
      ? list
          .map(
            (c, i) =>
              `<div class="opt"><div><b>${esc(c.label)}</b><br><span class="muted">${mins(c.x.est.minutes)} (−${(r.est.minutes - c.x.est.minutes).toFixed(1)} min) · ${c.x.est.grams.toFixed(1)} g · ${esc(c.note)}</span></div><button class="btn sm" type="button" data-i="${i}">${esc(t('order.apply'))}</button></div>`,
          )
          .join('')
      : `<div class="hint">${esc(t('order.none'))}</div>`);
  box.onclick = (ev) => {
    const i = ev.target.closest('[data-i]')?.dataset.i;
    if (i == null) return;
    setJob({ tweaks: { ...j.tweaks, [style]: { ...(j.tweaks[style] || {}), ...list[i].tweaks } } });
  };
}

// ---- re-price when money settings change (geometry is unchanged) ------------------------------------------------
export function reprice() {
  for (const c of cards) {
    const r = c.result;
    if (!c.style || !r || r.error || r.empty) continue;
    const e = estimate(r.meta.volume, r.meta.layers, r.meta.footprint ?? 0, state.settings, {
      wallArea: r.meta.wallArea,
      layer: r.meta.layer,
    });
    r.est = { ...e, price: suggestPrice(e.cost, c.style, state.settings) };
  }
  optCache.key = '';
  optPending = '';
  updateCards();
  renderOrderPanel();
}

export function openJobInStudio(job) {
  replaceJob(job);
}
export { cards };
