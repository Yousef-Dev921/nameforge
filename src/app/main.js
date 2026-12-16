import { initLang, getLang, setLang, onLang, LANGS, t } from './i18n.js';
import { state, restoreAutosave, subscribe, autosaveInfo, emit } from './state.js';
import * as store from './storage.js';
import * as engine from './engine.js';
import * as bridge from './bridge.js';
import { $, esc, icon, saveBlob, dateStr } from './ui/dom.js';
import { verifyPin, offerPin } from './ui/modal.js';
import * as studio from './ui/studio.js';
import * as batch from './ui/batch.js';
import * as orders from './ui/orders.js';
import * as printers from './ui/printers.js';
import * as settings from './ui/settings.js';
import * as guide from './ui/guide.js';

const TABS = [
  ['studio', 'nav.studio'],
  ['batch', 'nav.batch'],
  ['orders', 'nav.orders', 1],
  ['printers', 'nav.printers', 1],
  ['settings', 'nav.settings', 1],
  ['guide', 'nav.guide'],
];
const mounted = new Set();
let backupAt = 0;

async function boot() {
  initLang(store.prefs.get('lang', null));
  await restoreAutosave();
  await engine.loadSavedFonts();
  shell();
  printers.wire({ selectedResult: studio.selectedResult, partFileName: studio.partFileName });
  studio.mount($('#v-studio'));
  mounted.add('studio');
  bridge.autoConnect().then(() => studio.renderOrderPanel());
  bridge.onBridge(() => studio.renderOrderPanel());
  route();
  addEventListener('hashchange', route);
  subscribe((why) => {
    if (why === 'job') {
      batch.refresh();
      if (autosaveInfo().edits === 0) store.requestPersistence();
    }
    if (why === 'saved') watchStorage();
    if (why === 'saveFailed') banner('store.failed');
    if (why === 'fonts') studio.renderAll();
  });
  onLang(() => {
    renderHeader();
    mounted.clear();
    mounted.add('studio');
    ['batch', 'orders', 'printers', 'settings', 'guide'].forEach((id) => ($('#v-' + id).innerHTML = ''));
    show(state.tab, true);
  });
  store.onStatus((s) => {
    if (!s.ok) banner('store.failed');
  });
  navigator.storage?.persisted?.().then((p) => {
    if (!p) store.requestPersistence();
  });
}

function shell() {
  $('#app').innerHTML = `
  <header class="top"><a class="brand" href="#/studio" aria-label="NameForge"><svg aria-hidden="true"><use href="#i-logo"/></svg><span id="brandName"></span></a>
    <nav class="nav" id="nav" aria-label="Main"></nav><div class="right" id="right"></div></header>
  <main id="main" tabindex="-1"><div id="banners"></div>
    ${['studio', 'batch', 'orders', 'printers', 'settings', 'guide'].map((id) => `<section id="v-${id}" ${id === 'studio' ? '' : 'hidden'}></section>`).join('')}</main>
  <footer class="foot"><span>NameForge v${__VERSION__}</span><span>·</span><a href="https://github.com/Yousef-Dev921/nameforge" target="_blank" rel="noopener noreferrer">GitHub</a><span>·</span><a href="https://github.com/Yousef-Dev921/nameforge/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT</a></footer>`;
  renderHeader();
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (b) location.hash = '#/' + b.dataset.t;
  });
}

function renderHeader() {
  $('#brandName').textContent = t('app.name');
  $('#skip').textContent = t('skip');
  const customer = state.mode === 'customer';
  $('#nav').innerHTML = TABS.filter((x) => !(x[2] && customer))
    .map(
      ([id, key]) =>
        `<button type="button" data-t="${id}" ${state.tab === id ? 'aria-current="page"' : ''}>${esc(t(key))}</button>`,
    )
    .join('');
  $('#right').innerHTML = `
    <select id="langSel" class="compact" aria-label="${esc(t('lang.label'))}">${Object.entries(LANGS)
      .map(([k, v]) => `<option value="${k}" ${getLang() === k ? 'selected' : ''}>${esc(v.name)}</option>`)
      .join('')}</select>
    <div class="seg" role="group" aria-label="Mode"><button type="button" data-m="operator" aria-pressed="${!customer}">${esc(t('mode.operator'))}</button><button type="button" data-m="customer" aria-pressed="${customer}">${esc(t('mode.customer'))}</button></div>
    <button class="icon-btn" type="button" id="themeBtn" aria-label="${esc(t('theme.toggle'))}" title="${esc(t('theme.toggle'))}">${icon('moon')}</button>`;
  $('#main').className = customer ? 'customer' : '';
  $('#langSel').onchange = (e) => {
    setLang(e.target.value);
    store.prefs.set('lang', e.target.value);
  };
  $('#themeBtn').onclick = () => {
    const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = d;
    store.prefs.set('theme', d);
  };
  $('#right').querySelector('.seg').onclick = async (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m || m === state.mode) return;
    if (m === 'customer') await offerPin();
    if (m === 'operator' && !(await verifyPin())) return;
    state.mode = m;
    store.prefs.set('mode', m);
    if (m === 'customer' && TABS.some((x) => x[0] === state.tab && x[2])) location.hash = '#/studio';
    renderHeader();
    studio.renderAll();
    emit('mode');
  };
}

function route() {
  let id = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'studio';
  const def = TABS.find((x) => x[0] === id);
  if (!def || (def[2] && state.mode === 'customer')) id = 'studio';
  show(id);
}

function show(id, force = false) {
  if (state.tab === id && !force && mounted.has(id)) {
    renderHeader();
    return;
  }
  state.tab = id;
  for (const [k] of TABS) $('#v-' + k).hidden = k !== id;
  const root = $('#v-' + id);
  if (!mounted.has(id) || force) {
    mounted.add(id);
    if (id === 'batch') batch.mount(root);
    else if (id === 'orders') orders.mount(root, { onOpen: () => (location.hash = '#/studio') });
    else if (id === 'printers') printers.mount(root);
    else if (id === 'settings')
      settings.mount(root, { onGeometryChange: () => {}, onMoney: () => studio.reprice() });
    else if (id === 'guide') guide.mount(root);
  } else if (id === 'orders') orders.render(root);
  else if (id === 'batch') batch.refresh();
  renderHeader();
  if (id === 'studio') studio.cards.forEach((c) => c.viewer.resize());
  document.title = `${t(TABS.find((x) => x[0] === id)[1])} · NameForge`;
}

// ---- banners: storage health and backup reminders ------------------------------------------------------------
function banner(key, action) {
  const host = $('#banners');
  if (host.querySelector(`[data-b="${key}"]`)) return;
  const el = document.createElement('div');
  el.className = 'banner';
  el.dataset.b = key;
  el.setAttribute('role', 'alert');
  el.innerHTML = `<span>${esc(t(key))}</span><span class="btnrow" style="margin:0">${action ? `<button class="btn sm" type="button" data-a>${esc(t(action.label))}</button>` : ''}<button class="btn sm sec" type="button" data-x aria-label="${esc(t('common.cancel'))}">✕</button></span>`;
  host.appendChild(el);
  el.querySelector('[data-x]').onclick = () => el.remove();
  if (action)
    el.querySelector('[data-a]').onclick = () => {
      action.run();
      el.remove();
    };
}
async function watchStorage() {
  const a = autosaveInfo();
  if (a.edits >= 40 && a.edits - backupAt >= (backupAt ? 80 : 40)) {
    backupAt = a.edits;
    banner('banner.backup', {
      label: 'banner.backupNow',
      run: async () =>
        saveBlob(
          `nameforge-backup-${dateStr()}.json`,
          await store.exportAll(state.settings),
          'application/json',
        ),
    });
  }
  const u = await store.usage();
  if (u.ratio > 0.8) banner('banner.quota');
}

boot();
