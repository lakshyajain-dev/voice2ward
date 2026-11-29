import test from 'node:test';
import assert from 'node:assert/strict';
import { findNearestIndianPlace, searchLocalIndianPlaces } from './mapsService';

test('searchLocalIndianPlaces instantly finds Jodhpur and its major localities', () => {
  const results = searchLocalIndianPlaces('Jodhpur');
  assert.ok(results.length >= 5, 'Should return Jodhpur city + localities');
  assert.equal(results[0].city, 'Jodhpur');
  assert.ok(results.some((r) => r.locality === 'Sardarpura'));
  assert.ok(results.some((r) => r.locality === 'Shastri Nagar'));
  assert.ok(Math.abs(results[0].lat - 26.2389) < 0.01);
  assert.ok(Math.abs(results[0].lon - 73.0243) < 0.01);
});

test('findNearestIndianPlace resolves Jodhpur coordinates accurately offline', () => {
  const nearest = findNearestIndianPlace(26.277, 73.009);
  assert.equal(nearest.city, 'Jodhpur');
  assert.equal(nearest.locality, 'Sardarpura');
});
