// STL (binary) and 3MF writers. Both are plain mm, Z-up, flat on Z=0 -> opens in Bambu Studio, Orca,
// PrusaSlicer, Cura, Creality Print, etc.
import { zipSync, strToU8 } from 'fflate';

export function toSTL(tris, name = 'keychain') {
  const n = tris.length / 9;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const head = strToU8(('NameForge ' + name).slice(0, 79));
  new Uint8Array(buf).set(head, 0);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let i = 0; i < n; i++) {
    const k = i * 9;
    const ux = tris[k + 3] - tris[k],
      uy = tris[k + 4] - tris[k + 1],
      uz = tris[k + 5] - tris[k + 2];
    const vx = tris[k + 6] - tris[k],
      vy = tris[k + 7] - tris[k + 1],
      vz = tris[k + 8] - tris[k + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    dv.setFloat32(o, nx, true);
    dv.setFloat32(o + 4, ny, true);
    dv.setFloat32(o + 8, nz, true);
    for (let j = 0; j < 9; j++) dv.setFloat32(o + 12 + j * 4, tris[k + j], true);
    dv.setUint16(o + 48, 0, true);
    o += 50;
  }
  return new Uint8Array(buf);
}

const esc = (s) =>
  String(s).replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c],
  );

const f4 = (v) => +v.toFixed(4);
function meshXml(tris, id, name) {
  const idx = new Map();
  const verts = [];
  const tri = [];
  const vid = (x, y, z) => {
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let i = idx.get(k);
    if (i === undefined) {
      i = verts.length / 3;
      idx.set(k, i);
      verts.push(x, y, z);
    }
    return i;
  };
  for (let i = 0; i < tris.length; i += 9) {
    const a = vid(tris[i], tris[i + 1], tris[i + 2]),
      b = vid(tris[i + 3], tris[i + 4], tris[i + 5]),
      c = vid(tris[i + 6], tris[i + 7], tris[i + 8]);
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);
  }
  let vs = '',
    ts = '';
  for (let i = 0; i < verts.length; i += 3)
    vs += `<vertex x="${f4(verts[i])}" y="${f4(verts[i + 1])}" z="${f4(verts[i + 2])}"/>`;
  for (let i = 0; i < tri.length; i += 3)
    ts += `<triangle v1="${tri[i]}" v2="${tri[i + 1]}" v3="${tri[i + 2]}"/>`;
  return `<object id="${id}" type="model" name="${esc(name)}"><mesh><vertices>${vs}</vertices><triangles>${ts}</triangles></mesh></object>`;
}

/**
 * 3MF with one or more objects. Each part is { tris, x, y, name }: (x, y) is where the part's centre
 * sits on the plate, so the file opens ready to slice in Bambu Studio, OrcaSlicer, PrusaSlicer, Cura...
 */
export function to3MFParts(parts, { title = 'NameForge plate' } = {}) {
  const objs = parts.map((p, i) => meshXml(p.tris, i + 1, p.name || `part ${i + 1}`)).join('');
  const items = parts
    .map(
      (p, i) =>
        `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 ${f4(p.x)} ${f4(p.y)} 0" printable="1"/>`,
    )
    .join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${esc(title)}</metadata><metadata name="Application">NameForge</metadata><resources>${objs}</resources><build>${items}</build></model>`;
  const ct = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zipSync(
    { '[Content_Types].xml': strToU8(ct), '_rels/.rels': strToU8(rels), '3D/3dmodel.model': strToU8(model) },
    { level: 6 },
  );
}

// bedCenter: [x,y] places the object in the middle of the selected printer's plate.
export function to3MF(tris, { title = 'Keychain', bedCenter = [0, 0] } = {}) {
  return to3MFParts([{ tris, x: bedCenter[0], y: bedCenter[1], name: title }], { title });
}

export function toZip(files) {
  const o = {};
  for (const [name, data] of Object.entries(files)) o[name] = data;
  return zipSync(o, { level: 6 });
}
