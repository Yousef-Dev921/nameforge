// Application state: the current job (what the user is making), settings, undo/redo, autosave.
import { PRODUCTS, STYLES } from '../core/products.js';
import { DEFAULT_SETTINGS } from '../core/estimate.js';
import * as store from './storage.js';
import { getLang } from './i18n.js';

const HISTORY_MAX = 60;

export const defaultJob = () => ({
  product: 'keychain',
  text: '',
  text2: '',
  size: 'M',
  symbol: 'none',
  color: 'black',
  strip: true,
  thicken: true,
  selected: { keychain: 'formal', bagtag: 'tagClassic', bookmark: 'markClassic', nameplate: 'wedgeRaised' },
  fonts: {}, // styleId -> fontId (missing = the style's recommended first font)
  params: {}, // productId -> { key: value } user overrides
  tweaks: {}, // styleId -> one-off overrides from speed-up suggestions
  customer: '',
  priceOverride: null,
});

export const state = {
  job: defaultJob(),
  settings: loadSettings(),
  mode: store.prefs.get('mode', 'operator'),
  tab: 'studio',
  orders: [],
};

function loadSettings() {
  const saved = store.prefs.get('settings', {});
  const s = { ...DEFAULT_SETTINGS, ...saved };
  s.minPrice = { ...DEFAULT_SETTINGS.minPrice, ...(saved.minPrice || {}) };
  s.colors =
    Array.isArray(saved.colors) && saved.colors.length
      ? saved.colors
      : DEFAULT_SETTINGS.colors.map((c) => ({ ...c }));
  return s;
}
export function saveSettings() {
  store.prefs.set('settings', state.settings);
}
export function resetSettings() {
  store.prefs.del('settings');
  state.settings = loadSettings();
}

// ---- subscriptions --------------------------------------------------------------------------------------
const subs = new Set();
export const subscribe = (fn) => {
  subs.add(fn);
  return () => subs.delete(fn);
};
const notify = (why) => subs.forEach((f) => f(why));

// ---- job helpers ----------------------------------------------------------------------------------------
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const currentStyle = () => state.job.selected[state.job.product];
export const stylesOfProduct = (p = state.job.product) => PRODUCTS[p].styles;
export const fontFor = (styleId) => state.job.fonts[styleId] || STYLES[styleId].fonts[0];
export const paramsFor = (productId = state.job.product) => state.job.params[productId] || {};

const past = [];
let future = [],
  lastKey = '',
  lastAt = 0,
  saveTimer = 0;
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

/** Change the job. `key` coalesces rapid edits of the same field (typing) into one undo step. */
export function setJob(patch, { key = '', history = true } = {}) {
  const before = clone(state.job);
  Object.assign(state.job, patch);
  if (history) {
    const now = Date.now();
    if (!(key && key === lastKey && now - lastAt < 900)) {
      past.push(before);
      if (past.length > HISTORY_MAX) past.shift();
    }
    lastKey = key;
    lastAt = now;
    future = [];
  }
  autosave();
  notify('job');
}
export function undo() {
  if (!past.length) return;
  future.push(clone(state.job));
  state.job = past.pop();
  lastKey = '';
  autosave();
  notify('job');
}
export function redo() {
  if (!future.length) return;
  past.push(clone(state.job));
  state.job = future.pop();
  lastKey = '';
  autosave();
  notify('job');
}
export function replaceJob(job) {
  past.push(clone(state.job));
  future = [];
  state.job = { ...defaultJob(), ...job };
  lastKey = '';
  autosave();
  notify('job');
}

let saved = { at: 0, edits: 0 };
export const autosaveInfo = () => ({ ...saved });
function autosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await store.set('cur', clone(state.job));
      saved = { at: Date.now(), edits: saved.edits + 1 };
      notify('saved');
    } catch {
      notify('saveFailed');
    }
  }, 350);
}
export async function restoreAutosave() {
  const cur = await store.get('cur');
  if (!cur) state.job.text = getLang() === 'ar' ? 'نيم فورج' : 'NameForge'; // neutral sample on first visit
  if (cur && typeof cur === 'object')
    state.job = { ...defaultJob(), ...cur, selected: { ...defaultJob().selected, ...(cur.selected || {}) } };
  state.orders = await store.loadOrders();
}

export const settingsChanged = () => {
  saveSettings();
  notify('settings');
};
export const emit = notify;
