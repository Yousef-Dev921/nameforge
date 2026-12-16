// Single entry point used by the worker, the tests and the CLI-style scripts.
import { STYLES, PRODUCTS, resolveParams } from './products.js';
import { buildKeychain } from './builders/keychain.js';
import { buildBagTag } from './builders/bagtag.js';
import { buildBookmark } from './builders/bookmark.js';
import { buildNameplate } from './builders/nameplate.js';

const BUILDERS = {
  keychain: buildKeychain,
  bagtag: buildBagTag,
  bookmark: buildBookmark,
  nameplate: buildNameplate,
};
export function registerBuilder(productId, fn) {
  BUILDERS[productId] = fn;
}

/**
 * @param {object} a
 * @param {object} a.shaper  createShaper() instance
 * @param {{id:string,bytes:Uint8Array}} a.fontEntry
 * @param {string} a.text    main line
 * @param {string} [a.text2] optional second line
 * @param {string} a.style   style id (see STYLES)
 * @param {'S'|'M'|'L'} [a.sizeKey]
 * @param {string} [a.symbol]
 * @param {object} a.settings
 * @param {object} [a.params] saved per-product parameters
 * @param {object} [a.tweaks] one-off overrides (e.g. speed-up suggestions; `size` overrides sizeKey)
 */
export function generate(a) {
  const def = STYLES[a.style];
  if (!def) throw new Error(`Unknown style: ${a.style}`);
  const product = PRODUCTS[def.product];
  const build = BUILDERS[def.product];
  if (!build) throw new Error(`No builder for ${def.product}`);
  const params = resolveParams(product.id, a.params, a.tweaks);
  const sizeKey = (a.tweaks && a.tweaks.size) || a.sizeKey || 'M';
  return build({
    ...a,
    sizeKey,
    params,
    stripMarks: a.stripMarks !== false,
    autoThicken: a.autoThicken !== false,
  });
}
