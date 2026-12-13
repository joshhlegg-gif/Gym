import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openFoodFactsCandidate } from '../lib/nutrition-products.ts';

test('v3.6 label nutrients retain mL basis and convert sodium grams to mg', () => {
  const result = openFoodFactsCandidate({ code: '0012345678905', product_name: 'Synthetic milk', nutrition: { aggregated_set: { per: '100ml', nutrients: {
    'energy-kcal': {unit:'kcal',value:60}, proteins: {unit:'g',value:3}, carbohydrates: {unit:'g',value:5}, fat: {unit:'g',value:3}, sodium: {unit:'g',value:0.04},
  }}}}, '0012345678905');
  assert.equal(result.basis_unit,'mL');
  assert.equal(result.barcode,'0012345678905');
  assert.equal(result.calories_kcal,60);
  assert.equal(result.sodium_mg,40);
});
test('incomplete products and unknown basis never invent zero or volume conversion', () => {
  const unknown = openFoodFactsCandidate({code:'0012345678905',nutriments:{'fat_100g':0}});
  assert.equal(unknown.basis_unit,null);
  assert.equal(unknown.fat_g,null);
  const declared = openFoodFactsCandidate({nutrition_data_per:'100g',nutriments:{'fat_100g':0,'energy-kj_100g':418.4}});
  assert.equal(declared.fat_g,0);
  assert.ok(Math.abs(declared.calories_kcal-100)<1e-12);
  assert.equal(declared.protein_g,null);
});
test('qualified and incorrectly dimensioned source values stay unknown', () => {
  const candidate = openFoodFactsCandidate({nutrition:{aggregated_set:{per:'100g',nutrients:{proteins:{unit:'g',value:1,modifier:'<'},fat:{unit:'mg',value:100},sodium:{unit:'g',value:-1}}}}});
  assert.equal(candidate.protein_g,null);
  assert.equal(candidate.fat_g,null);
  assert.equal(candidate.sodium_mg,null);
});
