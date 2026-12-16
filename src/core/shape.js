// Arabic/Latin text -> vector outlines. HarfBuzz does the joining/ligatures/mark placement,
// bidi-js does the visual ordering of mixed Arabic + English runs.
import bidiFactory from 'bidi-js';
const bidi = bidiFactory();

const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭـ]/g; // harakat, quranic marks, tatweel

export function createShaper(hb) {
  const fonts = new Map();
  function getFont(entry) {
    let f = fonts.get(entry.id);
    if (!f) {
      const blob = new hb.Blob(entry.bytes);
      const face = new hb.Face(blob, 0);
      f = {
        face,
        font: new hb.Font(face),
        upem: face.upem,
        paths: new Map(),
        cps: new Set(face.collectUnicodes()),
      };
      fonts.set(entry.id, f);
    }
    return f;
  }

  function glyphContours(f, gid) {
    let c = f.paths.get(gid);
    if (c) return c;
    c = parseSvgPath(f.font.glyphToPath(gid));
    f.paths.set(gid, c);
    return c;
  }

  // returns {contours:[[ [x,y],.. ]], width, upem} in font units, baseline y=0
  function layout(text, entry, { stripMarks = true, tracking = 0 } = {}) {
    if (stripMarks) text = text.replace(MARKS, '');
    text = text.replace(/\s+/g, ' ').trim();
    const f = getFont(entry);
    // characters the font has no glyph for would print as an empty box (or vanish): drop and report them
    const dropped = [...new Set([...text].filter((c) => c !== ' ' && !f.cps.has(c.codePointAt(0))))];
    if (dropped.length)
      text = [...text]
        .filter((c) => !dropped.includes(c))
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
    if (!text) return { contours: [], width: 0, upem: f.upem, text, dropped };
    const { levels, paragraphs } = bidi.getEmbeddingLevels(text, undefined);
    // split into runs of equal embedding level
    let runs = [];
    for (let i = 0; i < text.length;) {
      let j = i;
      while (j < text.length && levels[j] === levels[i]) j++;
      runs.push({ s: text.slice(i, j), level: levels[i] });
      i = j;
    }
    // UAX#9 L2 on whole runs
    const max = Math.max(...runs.map((r) => r.level));
    const minOdd = Math.min(...runs.map((r) => r.level).filter((l) => l & 1), Infinity);
    for (let lv = max; lv >= minOdd && lv > 0; lv--) {
      for (let i = 0; i < runs.length;) {
        if (runs[i].level >= lv) {
          let j = i;
          while (j < runs.length && runs[j].level >= lv) j++;
          runs = [...runs.slice(0, i), ...runs.slice(i, j).reverse(), ...runs.slice(j)];
          i = j;
        } else i++;
      }
    }
    const contours = [];
    let pen = 0;
    for (const run of runs) {
      const buf = new hb.Buffer();
      buf.addText(run.s);
      buf.setDirection(run.level & 1 ? hb.Direction.RTL : hb.Direction.LTR);
      buf.guessSegmentProperties();
      hb.shape(f.font, buf);
      const info = buf.getGlyphInfosAndPositions();
      for (const g of info) {
        const gc = glyphContours(f, g.codepoint);
        const ox = pen + (g.xOffset || 0),
          oy = g.yOffset || 0;
        for (const c of gc) contours.push(c.map(([x, y]) => [x + ox, y + oy]));
        pen += (g.xAdvance || 0) + (run.level & 1 ? 0 : tracking * f.upem); // tighten Latin only: Arabic joins must not move
      }
      buf.destroy?.();
    }
    return { contours, width: pen, upem: f.upem, text, dropped, rtl: paragraphs[0].level === 1 };
  }
  // quick sanity check for user-supplied fonts: must parse and cover Latin and/or Arabic letters
  function inspect(entry) {
    try {
      const f = getFont(entry);
      const has = (ch) => f.cps.has(ch.codePointAt(0));
      let name = '';
      try {
        name = f.face.getName(4, 'en') || '';
      } catch {
        /* optional */
      }
      return {
        ok: f.cps.size > 0,
        glyphs: f.cps.size,
        hasLatin: has('A') && has('a'),
        hasArabic: has('\u0627') && has('\u0645'),
        name,
      };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }
  return { layout, inspect };
}

// "M x y L x y Q cx cy x y C ... Z" -> flattened closed contours
export function parseSvgPath(d) {
  const tok = d.match(/[MLQCZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const out = [];
  let cur = null;
  let i = 0;
  let px = 0,
    py = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    const cmd = tok[i++];
    if (cmd === 'M') {
      if (cur && cur.length > 2) out.push(cur);
      px = num();
      py = num();
      cur = [[px, py]];
    } else if (cmd === 'L') {
      px = num();
      py = num();
      cur.push([px, py]);
    } else if (cmd === 'Q') {
      const cx = num(),
        cy = num(),
        x = num(),
        y = num();
      const n = 10;
      for (let k = 1; k <= n; k++) {
        const t = k / n,
          u = 1 - t;
        cur.push([u * u * px + 2 * u * t * cx + t * t * x, u * u * py + 2 * u * t * cy + t * t * y]);
      }
      px = x;
      py = y;
    } else if (cmd === 'C') {
      const c1x = num(),
        c1y = num(),
        c2x = num(),
        c2y = num(),
        x = num(),
        y = num();
      const n = 12;
      for (let k = 1; k <= n; k++) {
        const t = k / n,
          u = 1 - t;
        cur.push([
          u ** 3 * px + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * x,
          u ** 3 * py + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * y,
        ]);
      }
      px = x;
      py = y;
    } else if (cmd === 'Z') {
      if (cur && cur.length > 2) out.push(cur);
      cur = null;
    }
  }
  if (cur && cur.length > 2) out.push(cur);
  return out;
}
