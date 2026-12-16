// Best-effort discovery of Bambu printers: they broadcast SSDP-style NOTIFY packets on UDP 2021 (and 1990).
import dgram from 'node:dgram';

export function parseNotify(text) {
  const h = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  if (!h.usn && !h['devname.bambu.com']) return null;
  return {
    type: 'bambu',
    serial: h.usn || '',
    name: h['devname.bambu.com'] || '',
    model: h['devmodel.bambu.com'] || '',
    host: (h.location || '').replace(/^https?:\/\//, ''),
  };
}

export function discover(ms = 5000) {
  return new Promise((resolve) => {
    const found = new Map();
    const socks = [];
    for (const port of [2021, 1990]) {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      s.on('message', (msg, rinfo) => {
        const d = parseNotify(msg.toString('utf8'));
        if (d) found.set(d.serial || rinfo.address, { ...d, host: d.host || rinfo.address });
      });
      s.on('error', () => {});
      try {
        s.bind(port, () => {
          try {
            if (port === 1990) s.addMembership('239.255.255.250');
          } catch {
            /* ignore */
          }
        });
      } catch {
        /* port busy */
      }
      socks.push(s);
    }
    setTimeout(() => {
      socks.forEach((s) => {
        try {
          s.close();
        } catch {
          /* ignore */
        }
      });
      resolve([...found.values()]);
    }, ms);
  });
}
