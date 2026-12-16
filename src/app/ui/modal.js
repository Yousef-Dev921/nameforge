// Accessible modal dialog (focus trap, Esc, restores focus) and the PIN flows built on it.
import { t } from '../i18n.js';
import * as store from '../storage.js';
import { esc, toast } from './dom.js';

let lastFocus = null;

/**
 * @param {{title:string,text?:string,fields?:{ph:string,type?:string,pin?:boolean}[],ok?:string,allowEmpty?:boolean,narrow?:boolean,html?:string,validate?:(v:string[])=>string|null}} o
 * @returns {Promise<string[]&{form:Object}|null>} entered values (+ `form`: every element with an id), or null if cancelled
 */
export function modal(o) {
  return new Promise((resolve) => {
    lastFocus = document.activeElement;
    const el = document.createElement('div');
    el.className = 'modal' + (o.narrow === false ? '' : ' narrow');
    el.innerHTML = `<form class="box" role="dialog" aria-modal="true" aria-labelledby="m-title">
      <h2 id="m-title">${esc(o.title)}</h2>${o.text ? `<p>${esc(o.text)}</p>` : ''}${o.html || ''}
      ${(o.fields || []).map((f) => `<input class="pin" type="${f.type || 'password'}" ${f.pin !== false ? 'inputmode="numeric" maxlength="8" autocomplete="off"' : ''} placeholder="${esc(f.ph)}" aria-label="${esc(f.ph)}">`).join('')}
      <div class="msg-err" role="alert"></div>
      <div class="btnrow"><button class="btn" type="submit">${esc(o.ok || t('common.ok'))}</button><button class="btn sec" type="button" data-x>${esc(t('common.cancel'))}</button></div></form>`;
    document.body.appendChild(el);
    const form = el.querySelector('form'),
      inputs = [...el.querySelectorAll('input')];
    (inputs[0] || el.querySelector('button')).focus();
    const done = (v) => {
      el.remove();
      document.removeEventListener('keydown', onKey, true);
      lastFocus?.focus?.();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        done(null);
      }
      if (e.key === 'Tab') {
        // keep focus inside the dialog
        const f = [...el.querySelectorAll('button,input,select,textarea,[tabindex]')].filter(
          (x) => !x.disabled,
        );
        if (!f.length) return;
        const first = f[0],
          last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    el.querySelector('[data-x]').onclick = () => done(null);
    el.addEventListener('mousedown', (e) => {
      if (e.target === el) done(null);
    });
    form.onsubmit = (e) => {
      e.preventDefault();
      const v = inputs.map((i) => i.value.trim());
      const err = el.querySelector('.msg-err');
      if (!o.allowEmpty && v.some((x) => !x)) {
        err.textContent = t('pin.enter');
        return;
      }
      if (o.validate) {
        const m = o.validate(v);
        if (m) {
          err.textContent = m;
          return;
        }
      }
      v.form = Object.fromEntries(
        [...form.elements]
          .filter((x) => x.id)
          .map((x) => [x.id, x.type === 'checkbox' ? x.checked : x.value]),
      );
      done(v);
    };
  });
}

// ---- PIN ----------------------------------------------------------------------------------------------
const KEY = 'pin';
export const pinSet = () => !!store.prefs.get(KEY, '');
async function hashPin(p) {
  const data = new TextEncoder().encode('nameforge-pin:' + p);
  if (globalThis.crypto?.subtle)
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  let x = 5381;
  for (const b of data) x = ((x << 5) + x + b) >>> 0;
  return 'x' + x;
}
const validPin = (v) => (v.every((x) => !x || /^\d{4,8}$/.test(x)) ? null : t('pin.short'));

export async function verifyPin(title = t('pin.title'), text = t('pin.text')) {
  const stored = store.prefs.get(KEY, '');
  if (!stored) return true;
  for (;;) {
    const v = await modal({
      title,
      text,
      fields: [{ ph: t('pin.ph') }],
      ok: t('pin.unlock'),
      validate: validPin,
    });
    if (!v) return false;
    if ((await hashPin(v[0])) === stored) return true;
    toast(t('pin.wrong'));
  }
}
export async function setPin() {
  if (!(await verifyPin(t('pin.current'), t('pin.currentText')))) return false;
  const v = await modal({
    title: pinSet() ? t('pin.new') : t('pin.set'),
    text: t('pin.newText'),
    fields: [{ ph: t('pin.newPh') }, { ph: t('pin.repeatPh') }],
    ok: t('pin.save'),
    validate: validPin,
  });
  if (!v) return false;
  if (v[0] !== v[1]) {
    toast(t('pin.mismatch'));
    return false;
  }
  store.prefs.set(KEY, await hashPin(v[0]));
  toast(t('pin.saved'));
  return true;
}
export async function removePin() {
  if (!(await verifyPin(t('pin.removeTitle'), t('pin.removeText')))) return false;
  store.prefs.del(KEY);
  toast(t('pin.removed'));
  return true;
}
export async function offerPin() {
  if (pinSet() || store.prefs.get('pinAsked', false)) return;
  store.prefs.set('pinAsked', true);
  const v = await modal({
    title: t('pin.offerTitle'),
    text: t('pin.offerText'),
    fields: [{ ph: t('pin.offerPh') }],
    ok: t('pin.save'),
    allowEmpty: true,
    validate: validPin,
  });
  if (v && v[0]) {
    store.prefs.set(KEY, await hashPin(v[0]));
    toast(t('pin.saved'));
  }
}
