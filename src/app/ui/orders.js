import { STYLES } from '../../core/products.js';
import { t } from '../i18n.js';
import { state, replaceJob } from '../state.js';
import * as store from '../storage.js';
import { $, esc, money, saveBlob, dateStr } from './dom.js';

let filter = 'all',
  query = '';
export function mount(root, { onOpen }) {
  root.addEventListener('change', async (e) => {
    if (e.target.classList.contains('st')) {
      state.orders.find((o) => o.no === Number(e.target.dataset.no)).status = e.target.value;
      await store.saveOrders(state.orders);
      render(root);
    }
    if (e.target.id === 'oFilter') {
      filter = e.target.value;
      render(root);
    }
  });
  root.addEventListener('input', (e) => {
    if (e.target.id === 'oQuery') {
      query = e.target.value;
      render(root, true);
    }
  });
  root.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]')?.dataset.del,
      open = e.target.closest('[data-open]')?.dataset.open;
    if (del && confirm(t('orders.deleteQ'))) {
      state.orders = state.orders.filter((o) => o.no !== Number(del));
      await store.saveOrders(state.orders);
      render(root);
    }
    if (open) {
      const o = state.orders.find((x) => x.no === Number(open));
      if (o?.job) {
        replaceJob(o.job);
        onOpen();
      }
    }
    if (e.target.closest('#oCsv')) exportCsv();
  });
  render(root);
}

const csvCell = (v) => {
  v = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return `"${v.replace(/"/g, '""')}"`;
};
function exportCsv() {
  const head = [
    'no',
    'time',
    'customer',
    'text',
    'text2',
    'product',
    'design',
    'font',
    'size',
    'colour',
    'price',
    'cost',
    'status',
  ];
  const rows = state.orders.map((o) =>
    [
      o.no,
      o.at,
      o.customer,
      o.text,
      o.text2,
      o.product,
      o.style,
      o.font,
      o.size,
      o.color,
      o.price.toFixed(2),
      o.cost.toFixed(2),
      o.status,
    ]
      .map(csvCell)
      .join(','),
  );
  saveBlob(`nameforge-orders-${dateStr()}.csv`, '﻿' + [head.join(','), ...rows].join('\n'), 'text/csv');
}

export function render(root, keepFocus = false) {
  const today = new Date().toDateString();
  const td = state.orders.filter((o) => new Date(o.at).toDateString() === today);
  const sum = (a, k) => a.reduce((s, o) => s + o[k], 0),
    done = td.filter((o) => o.status === 'Completed');
  const q = query.trim().toLowerCase();
  const rows = state.orders
    .filter(
      (o) =>
        (filter === 'all' || o.status === filter) &&
        (!q || [o.text, o.text2, o.customer, o.color].join(' ').toLowerCase().includes(q)),
    )
    .slice()
    .reverse();
  const had = keepFocus && document.activeElement?.id === 'oQuery';
  root.innerHTML = `<div class="stat-row">
    <div class="stat"><b>${td.length}</b><span>${esc(t('orders.today'))}</span></div>
    <div class="stat"><b>${money(sum(done, 'price'))}</b><span>${esc(t('orders.revenue'))}</span></div>
    <div class="stat"><b>${money(sum(done, 'price') - sum(done, 'cost'))}</b><span>${esc(t('orders.profit'))}</span></div>
    <div class="stat"><b>${td.filter((o) => o.status !== 'Completed').length}</b><span>${esc(t('orders.open'))}</span></div></div>
  <section class="panel"><div class="toolbar"><input id="oQuery" type="search" placeholder="${esc(t('orders.search'))}" value="${esc(query)}" style="max-width:280px" aria-label="${esc(t('orders.search'))}">
    <select id="oFilter" class="compact" aria-label="${esc(t('col.status'))}"><option value="all">${esc(t('orders.all'))}</option>${['Pending', 'Printing', 'Completed'].map((s) => `<option value="${s}" ${filter === s ? 'selected' : ''}>${esc(t('status.' + s))}</option>`).join('')}</select>
    <span class="grow"></span><button class="btn sec sm" type="button" id="oCsv">${esc(t('orders.csv'))}</button></div>
    <div class="table-wrap"><table><thead><tr>${['no', 'time', 'customer', 'text', 'design', 'colour', 'price', 'status'].map((k) => `<th scope="col">${esc(t('col.' + k))}</th>`).join('')}<th></th></tr></thead><tbody>
    ${
      rows
        .map(
          (
            o,
          ) => `<tr><td>#${String(o.no).padStart(3, '0')}</td><td>${new Date(o.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(o.customer || '—')}</td><td dir="auto" style="font-size:17px">${esc(o.text)}${o.text2 ? `<br><small class="muted">${esc(o.text2)}</small>` : ''}</td><td>${esc(t('product.' + (o.product || 'keychain')))} · ${esc(STYLES[o.style] ? t('style.' + o.style) : o.style)}</td><td><span class="dot" style="background:${esc(o.colorHex)}"></span>${esc(o.color)}</td><td>${money(o.price)}</td>
      <td><select data-no="${o.no}" class="st compact" aria-label="${esc(t('col.status'))}">${['Pending', 'Printing', 'Completed'].map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${esc(t('status.' + s))}</option>`).join('')}</select></td>
      <td>${o.job ? `<button class="btn sm sec" type="button" data-open="${o.no}">${esc(t('orders.reprint'))}</button> ` : ''}<button class="btn sm danger" type="button" data-del="${o.no}" aria-label="Delete">✕</button></td></tr>`,
        )
        .join('') || `<tr><td colspan="9" class="muted">${esc(t('orders.empty'))}</td></tr>`
    }
    </tbody></table></div></section>`;
  if (had) {
    const i = $('#oQuery', root);
    i.focus();
    i.setSelectionRange(i.value.length, i.value.length);
  }
}
