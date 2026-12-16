// Client for the optional local NameForge Bridge (see /bridge). Only talks to http://127.0.0.1 / localhost.
import * as store from './storage.js';

export const bridge = {
  url: 'http://127.0.0.1:8765',
  token: '',
  connected: false,
  printers: [],
  drivers: [],
  slicer: { enabled: false, command: '' },
  error: '',
};
const listeners = new Set();
export const onBridge = (f) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const emit = () => listeners.forEach((f) => f(bridge));
export const isConnected = () => bridge.connected;

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
async function api(path, init = {}) {
  const res = await fetch(bridge.url + path, {
    targetAddressSpace: 'loopback', // lets Chromium show its "local network access" prompt for the hosted page
    ...init,
    headers: { Authorization: `Bearer ${bridge.token}`, ...(init.headers || {}) },
    signal: AbortSignal.timeout(init.timeout || 120000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(new Error(body.error || `HTTP ${res.status}`), {
      status: res.status,
      code: body.code,
    });
  return body;
}

export async function connect(url, token, { remember = true } = {}) {
  url = url.trim().replace(/\/$/, '');
  if (!LOCAL.test(url)) {
    bridge.error = 'The bridge address must be http://127.0.0.1:PORT or http://localhost:PORT';
    bridge.connected = false;
    emit();
    return false;
  }
  Object.assign(bridge, { url, token: token.trim(), error: '' });
  try {
    const h = await fetch(url + '/api/health', {
      targetAddressSpace: 'loopback',
      signal: AbortSignal.timeout(4000),
    }).then((r) => r.json());
    if (h.name !== 'nameforge-bridge') throw new Error('that is not a NameForge bridge');
    const p = await api('/api/printers');
    bridge.printers = p.printers;
    bridge.drivers = p.drivers;
    bridge.slicer = (await api('/api/slicer')).slicer;
    bridge.connected = true;
    if (remember) store.prefs.set('bridge', { url, token: bridge.token });
  } catch (e) {
    bridge.connected = false;
    bridge.error = e.status === 401 ? 'wrong token' : e.message || 'cannot reach the bridge';
  }
  emit();
  return bridge.connected;
}
export function disconnect() {
  bridge.connected = false;
  bridge.token = '';
  store.prefs.del('bridge');
  emit();
}

/** Reconnect from storage, or from a #bridge=<token> link served by the bridge itself. */
export async function autoConnect() {
  const m = location.hash.match(/bridge=([\w-]+)/);
  if (m && /^https?:/.test(location.origin) && LOCAL.test(location.origin)) {
    history.replaceState(null, '', location.pathname);
    return connect(location.origin, m[1]);
  }
  const saved = store.prefs.get('bridge', null);
  if (saved) return connect(saved.url, saved.token);
  return false;
}

export async function refresh() {
  const p = await api('/api/printers');
  bridge.printers = p.printers;
  bridge.slicer = (await api('/api/slicer')).slicer;
  emit();
}
export const addPrinter = async (b) => {
  const r = await api('/api/printers', { method: 'POST', body: JSON.stringify(b) });
  await refresh();
  return r.printer;
};
export const removePrinter = async (id) => {
  await api('/api/printers/' + id, { method: 'DELETE' });
  await refresh();
};
export const testPrinter = (id) => api(`/api/printers/${id}/test`, { method: 'POST', timeout: 30000 });
export const discover = () => api('/api/discover?ms=4000', { timeout: 15000 });
export const setSlicer = async (s) => {
  bridge.slicer = (await api('/api/slicer', { method: 'PUT', body: JSON.stringify(s) })).slicer;
  emit();
};
export const send = (printerId, name, data, { print = false } = {}) =>
  api(
    `/api/send?printer=${encodeURIComponent(printerId)}&name=${encodeURIComponent(name)}&print=${print ? 1 : 0}`,
    { method: 'POST', body: data, headers: { 'Content-Type': 'application/octet-stream' } },
  );
