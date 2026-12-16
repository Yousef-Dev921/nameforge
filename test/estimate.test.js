import test from 'node:test';
import assert from 'node:assert/strict';
import { estimate, suggestPrice, DEFAULT_SETTINGS } from '../src/core/estimate.js';

test('more plastic costs more and takes longer', () => {
  const a = estimate(1000, 16, 400, DEFAULT_SETTINGS),
    b = estimate(3000, 16, 1200, DEFAULT_SETTINGS);
  assert.ok(b.grams > a.grams && b.minutes > a.minutes && b.cost > a.cost);
});

test('thick parts are priced as mostly infill, not solid', () => {
  const thin = estimate(3000, 16, 1000, DEFAULT_SETTINGS); // 3 mm average
  const thick = estimate(30000, 110, 1000, DEFAULT_SETTINGS); // 30 mm average
  assert.ok(thick.grams / 30000 < thin.grams / 3000);
});

test('suggested price respects the minimum and rounds up to the step', () => {
  const s = { ...DEFAULT_SETTINGS, roundStep: 0.5 };
  assert.equal(suggestPrice(0.1, 'formal', s), s.minPrice.formal);
  const p = suggestPrice(5, 'formal', s);
  assert.equal(p % 0.5, 0);
  assert.ok(p >= 5 * (1 + s.margin / 100));
});
