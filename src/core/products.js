// Product & style catalogue. Plain data only (no heavy imports): shared by the UI and the worker.
// `params` describe every tunable dimension; the UI builds its "Advanced" panel straight from them.

export const PRODUCTS = {
  keychain: {
    id: 'keychain',
    name: 'Keychain',
    timeBudget: 1,
    styles: ['formal', 'artistic', 'linked', 'crazy'],
    sizes: { S: { maxW: 28, maxH: 9 }, M: { maxW: 36, maxH: 11 }, L: { maxW: 44, maxH: 12 } },
    lines: 2,
    params: [
      { key: 'holeD', min: 3, max: 8, step: 0.1, def: 4.5, unit: 'mm' },
      { key: 'holeWall', min: 2.4, max: 6, step: 0.1, def: 3, unit: 'mm' },
      { key: 'baseT', min: 1.2, max: 4, step: 0.2, def: 2, unit: 'mm' },
      { key: 'textH', min: 0.6, max: 2.4, step: 0.2, def: 1.2, unit: 'mm' },
      { key: 'decor', type: 'bool', def: true },
    ],
  },
  bagtag: {
    id: 'bagtag',
    name: 'Bag tag',
    timeBudget: 1.8,
    styles: ['tagClassic', 'tagEngraved'],
    sizes: { S: { maxW: 46, maxH: 13 }, M: { maxW: 58, maxH: 16 }, L: { maxW: 70, maxH: 19 } },
    lines: 2,
    params: [
      { key: 'slotLen', min: 8, max: 26, step: 1, def: 14, unit: 'mm' },
      { key: 'slotW', min: 3, max: 10, step: 0.5, def: 4.5, unit: 'mm' },
      { key: 'corner', min: 1, max: 10, step: 0.5, def: 5, unit: 'mm' },
      { key: 'baseT', min: 1.6, max: 4, step: 0.2, def: 2.4, unit: 'mm' },
      { key: 'textH', min: 0.6, max: 2.4, step: 0.2, def: 1.0, unit: 'mm' },
      { key: 'decor', type: 'bool', def: true },
    ],
  },
  bookmark: {
    id: 'bookmark',
    name: 'Bookmark',
    timeBudget: 1.8,
    styles: ['markClassic', 'markRibbon'],
    sizes: { S: { maxW: 70, maxH: 14 }, M: { maxW: 88, maxH: 17 }, L: { maxW: 104, maxH: 20 } },
    lines: 2,
    params: [
      { key: 'length', min: 100, max: 180, step: 5, def: 140, unit: 'mm' },
      { key: 'width', min: 30, max: 50, step: 1, def: 38, unit: 'mm' },
      { key: 'holeD', min: 0, max: 8, step: 0.5, def: 4, unit: 'mm' },
      { key: 'baseT', min: 1, max: 3, step: 0.2, def: 1.4, unit: 'mm' },
      { key: 'textH', min: 0.4, max: 1.6, step: 0.2, def: 0.6, unit: 'mm' },
      { key: 'decor', type: 'bool', def: true },
    ],
  },
  nameplate: {
    id: 'nameplate',
    name: 'Desk nameplate',
    timeBudget: 4,
    styles: ['wedgeRaised', 'wedgeEngraved'],
    sizes: { S: { maxW: 50, maxH: 12 }, M: { maxW: 70, maxH: 15 }, L: { maxW: 90, maxH: 18 } },
    lines: 2,
    params: [
      { key: 'angle', min: 30, max: 65, step: 1, def: 50, unit: '°' },
      { key: 'baseT', min: 1.6, max: 4, step: 0.2, def: 2, unit: 'mm' },
      { key: 'textH', min: 0.8, max: 2.4, step: 0.2, def: 1.6, unit: 'mm' },
      { key: 'corner', min: 1, max: 8, step: 0.5, def: 3, unit: 'mm' },
      { key: 'decor', type: 'bool', def: true },
    ],
  },
};

const F = (id, product, name, blurb, fonts) => ({ id, product, name, blurb, fonts });
export const STYLES = {
  formal: F('formal', 'keychain', 'Formal', 'Clean plate, raised lettering, fine border.', [
    'cairo',
    'tajawal',
    'mada',
  ]),
  artistic: F('artistic', 'keychain', 'Artistic', 'Silhouette follows the lettering, contour line.', [
    'arefruqaa',
    'elmessiri',
    'reemkufi',
    'amiri',
  ]),
  linked: F(
    'linked',
    'keychain',
    'Linked Name',
    'No frame: the letters themselves are the keychain, joined as one piece with a ring.',
    ['baloo', 'lalezar', 'changa', 'cairo', 'lemonada'],
  ),
  crazy: F('crazy', 'keychain', 'Crazy Creative', 'Cloud-shaped, tilted text, engraved dots.', [
    'lalezar',
    'rakkas',
    'baloo',
    'changa',
    'lemonada',
  ]),
  tagClassic: F('tagClassic', 'bagtag', 'Classic', 'Rounded plate, strap slot, raised text and border.', [
    'cairo',
    'tajawal',
    'mada',
    'baloo',
  ]),
  tagEngraved: F('tagEngraved', 'bagtag', 'Engraved', 'Thick plate with the text cut into it.', [
    'cairo',
    'tajawal',
    'baloo',
    'changa',
  ]),
  markClassic: F(
    'markClassic',
    'bookmark',
    'Classic',
    'Long strip, name along its length, border, tassel hole.',
    ['cairo', 'tajawal', 'amiri', 'elmessiri'],
  ),
  markRibbon: F('markRibbon', 'bookmark', 'Ribbon', 'Swallow-tail end, name along its length.', [
    'elmessiri',
    'arefruqaa',
    'cairo',
    'lemonada',
  ]),
  wedgeRaised: F('wedgeRaised', 'nameplate', 'Raised', 'Wedge that stands by itself, raised lettering.', [
    'cairo',
    'tajawal',
    'baloo',
    'lalezar',
  ]),
  wedgeEngraved: F('wedgeEngraved', 'nameplate', 'Engraved', 'Wedge with the name cut into the slope.', [
    'cairo',
    'tajawal',
    'baloo',
    'changa',
  ]),
};

export const productOf = (styleId) => PRODUCTS[STYLES[styleId].product];

// product defaults, then the user's saved values, then one-off tweaks (e.g. the speed-up suggestions)
export function resolveParams(productId, saved = {}, tweaks = {}) {
  const out = {};
  for (const p of PRODUCTS[productId].params) out[p.key] = p.def;
  for (const [k, v] of Object.entries(saved || {})) if (k in out) out[k] = v;
  for (const [k, v] of Object.entries(tweaks || {})) if (k !== 'size') out[k] = v;
  return out;
}

/** Time the operator is happy to spend on one part of this style, in minutes (settings target x product budget). */
export const targetMinutes = (styleId, settings) =>
  settings.targetMax * PRODUCTS[STYLES[styleId].product].timeBudget;
