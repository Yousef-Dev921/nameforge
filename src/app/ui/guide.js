import { t } from '../i18n.js';
import * as engine from '../engine.js';
import { esc } from './dom.js';

export function mount(root) {
  const li = (keys) => keys.map((k) => `<li>${esc(t(k))}</li>`).join('');
  root.innerHTML = `<div class="grid2">
  <section class="panel"><h2>${esc(t('guide.flow'))}</h2><ol style="line-height:1.8;padding-inline-start:22px;margin:0">${li(['guide.f1', 'guide.f2', 'guide.f3', 'guide.f4', 'guide.f5'])}</ol><p class="muted">${esc(t('guide.note'))}</p></section>
  <section class="panel"><h2>${esc(t('guide.enforces'))}</h2><ul style="line-height:1.8;padding-inline-start:20px;margin:0">${li(['guide.e1', 'guide.e2', 'guide.e3', 'guide.e4', 'guide.e5', 'guide.e6'])}</ul></section>
  <section class="panel"><h2>${esc(t('guide.fonts'))}</h2><p class="muted">${esc(t('guide.fontsNote'))}</p><ul style="padding-inline-start:20px;margin:0;line-height:1.7">${engine
    .bundledFonts()
    .map(
      (f) =>
        `<li><b>${esc(f.name)}</b> <span class="muted">— ${esc(f.copyright)} · ${esc(f.license)}</span></li>`,
    )
    .join('')}</ul></section>
  <section class="panel"><h2>${esc(t('guide.about'))}</h2><p>${esc(t('guide.aboutText'))}</p><div class="kv"><span>${esc(t('order.printer'))}</span><b>${esc(t('about.printerA1'))}</b><span>~</span><b>${esc(t('about.estimate'))}</b></div>
    <h3 style="margin-block:16px 8px">${esc(t('guide.keys'))}</h3><ul style="padding-inline-start:20px;margin:0;line-height:1.7">${li(['guide.k1', 'guide.k2'])}<li>Ctrl/⌘ + Z · Ctrl/⌘ + Shift + Z</li></ul></section></div>`;
}
