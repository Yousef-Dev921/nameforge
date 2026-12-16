// Network guards: the bridge only ever talks to printers on the local network.
import net from 'node:net';

const priv4 = (a) =>
  a[0] === 10 ||
  a[0] === 127 ||
  (a[0] === 169 && a[1] === 254) ||
  (a[0] === 172 && a[1] >= 16 && a[1] <= 31) ||
  (a[0] === 192 && a[1] === 168);

/** true for RFC1918 / loopback / link-local IPv4, *.local, *.lan, bare hostnames (no dots) and IPv6 ULA/link-local. */
export function isLanHost(host) {
  if (typeof host !== 'string' || !host || host.length > 253) return false;
  if (/[\s/@?#\\]/.test(host)) return false; // no URL syntax smuggled into a "host"
  if (net.isIPv4(host)) return priv4(host.split('.').map(Number));
  if (net.isIPv6(host)) {
    const h = host.toLowerCase();
    return h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd');
  }
  const h = host.toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(h)) return false;
  return (
    !h.includes('.') ||
    h.endsWith('.local') ||
    h.endsWith('.lan') ||
    h.endsWith('.home.arpa') ||
    h.endsWith('.internal')
  );
}

export const hostPort = (host, port) => (net.isIPv6(host) ? `[${host}]:${port}` : `${host}:${port}`);
