// Bambu Lab printers in LAN mode: FTPS (implicit TLS, port 990) for the file, MQTT over TLS (8883) to start it.
// EXPERIMENTAL: written from the public LAN-mode protocol and not verified on hardware.
// Requires the optional dependencies `basic-ftp` and `mqtt`.
import tls from 'node:tls';
import { Readable } from 'node:stream';
import { hostPort } from '../net.mjs';

const need = async (pkg) => {
  try {
    return await import(pkg);
  } catch {
    throw new Error(
      `Bambu support needs the optional package "${pkg}": run  npm install ${pkg}  in the NameForge folder`,
    );
  }
};

function probe(host, port) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host, port, rejectUnauthorized: false, timeout: 6000 }, () => {
      s.end();
      resolve(true);
    });
    s.on('error', reject);
    s.on('timeout', () => {
      s.destroy();
      reject(new Error(`timeout on port ${port}`));
    });
  });
}

/** The MQTT message that starts a print from a sliced .gcode.3mf already on the printer's SD card. */
export function startPayload(fileName) {
  return {
    print: {
      sequence_id: '0',
      command: 'project_file',
      param: 'Metadata/plate_1.gcode',
      project_id: '0',
      profile_id: '0',
      task_id: '0',
      subtask_id: '0',
      subtask_name: fileName.replace(/\.gcode\.3mf$|\.3mf$/i, ''),
      url: `file:///sdcard/${fileName}`,
      bed_type: 'auto',
      timelapse: false,
      bed_leveling: true,
      flow_cali: true,
      vibration_cali: true,
      layer_inspect: false,
      use_ams: false,
    },
  };
}

export const bambu = {
  type: 'bambu',
  label: 'Bambu Lab (LAN mode, experimental)',
  needsGcode: false,
  acceptsSlicedOnly: true,
  defaultPort: 990,
  async test(p) {
    await probe(p.host, 990);
    await probe(p.host, 8883);
    return { ok: true, detail: 'FTPS and MQTT ports reachable (login not tested)' };
  },
  async upload(p, { name, data, print, sliced }) {
    if (!p.accessCode) throw new Error('missing access code');
    const { Client } = await need('basic-ftp');
    const c = new Client(15000);
    try {
      await c.access({
        host: p.host,
        port: 990,
        user: 'bblp',
        password: p.accessCode,
        secure: 'implicit',
        secureOptions: { rejectUnauthorized: false },
      });
      await c.uploadFrom(Readable.from(data), name);
    } finally {
      c.close();
    }
    let started = false;
    if (print) {
      if (!sliced) throw new Error('file uploaded, but a print can only be started from a sliced .gcode.3mf');
      if (!p.serial) throw new Error('file uploaded; add the printer serial number to start prints');
      const mqtt = await need('mqtt');
      const cl = mqtt.connect(`mqtts://${hostPort(p.host, 8883)}`, {
        username: 'bblp',
        password: p.accessCode,
        rejectUnauthorized: false,
        connectTimeout: 10000,
      });
      await new Promise((res, rej) => {
        cl.once('connect', res);
        cl.once('error', rej);
      });
      await new Promise((res, rej) =>
        cl.publish(`device/${p.serial}/request`, JSON.stringify(startPayload(name)), (e) =>
          e ? rej(e) : res(),
        ),
      );
      cl.end();
      started = true;
    }
    return { uploaded: name, started };
  },
};
