import { t } from '../i18n.js';
import { state } from '../state.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) =>
  String(s ?? '').replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

export const money = (v) => `${state.settings.currency || 'SAR'} ${(Math.round(v * 100) / 100).toFixed(2)}`;
export const mins = (m) => (m < 1 ? '<1 min' : `${m.toFixed(m < 10 ? 1 : 0)} min`);

export function toast(msg, ms = 2600) {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function saveBlob(name, data, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 600);
}

/** Small JPEG thumbnail of a WebGL canvas (needs preserveDrawingBuffer). */
export function thumbnail(canvas, w = 240) {
  try {
    const h = Math.round((w * canvas.height) / canvas.width);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(canvas, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return '';
  }
}

export const fileSlug = (s) =>
  String(s)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'part';
export const dateStr = (d = new Date()) => d.toISOString().slice(0, 10);
export { t };
