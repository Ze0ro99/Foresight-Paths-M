import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261230190000_marketplace_total_fifteen_percent_cost_cap.sql', import.meta.url), 'utf8');
const rentalStart = migration.indexOf('create or replace function public.refresh_agent_marketplace_reference_price');
const saleStart = migration.indexOf('create or replace function public.refresh_agent_marketplace_sale_price');
assert.ok(rentalStart >= 0 && saleStart > rentalStart);
const rental = migration.slice(rentalStart, saleStart);
const sale = migration.slice(saleStart);

test('rental demand premium and seller input share one 115-percent workload-cost ceiling', () => {
  assert.match(rental, /v_cost := greatest\(1, ceil\(v_policy\.base_pfos_per_effort_unit::numeric \* v_effort\)\)/);
  assert.match(rental, /v_cap := ceil\(v_cost \* \(10000 \+ v_policy\.seller_markup_cap_bps\) \/ 10000\)/);
  assert.match(rental, /v_reference := least\(v_cap, greatest\(1, ceil\([\s\S]*?v_cost \* \(10000 \+ v_demand_bps\)/);
  assert.match(rental, /v_final := least\(v_pricing\.seller_price_pfos::numeric, v_cap\)/);
  assert.match(rental, /floor\(\(v_final - v_cost\) \* 10000 \/ v_cost\)/);
  assert.match(rental, /'estimated_cost_basis_pfos', v_cost::text/);
  assert.match(rental, /'maximum_price_pfos', v_cap::text/);
  assert.doesNotMatch(rental, /v_cap := ceil\(v_reference \*/);
});

test('permanent sale uses the same total 115-percent workload-cost ceiling', () => {
  assert.match(sale, /v_cost:=greatest\(1,ceil\(v_policy\.base_pfos_per_effort_unit::numeric\*v_effort\)\)/);
  assert.match(sale, /v_cap:=ceil\(v_cost\*\(10000\+v_policy\.seller_markup_cap_bps\)\/10000\)/);
  assert.match(sale, /v_reference:=least\(v_cap,greatest\(1,ceil\(v_cost\*\(10000\+v_demand_bps\)\/10000\)\)\)/);
  assert.match(sale, /v_final:=least\(v_pricing\.sale_seller_price_pfos::numeric,v_cap\)/);
  assert.match(sale, /floor\(\(v_final-v_cost\)\*10000\/v_cost\)/);
  assert.match(sale, /'estimated_cost_basis_pfos',v_cost::text/);
  assert.match(sale, /'sale_maximum_price_pfos',v_cap::text/);
  assert.doesNotMatch(sale, /v_cap:=ceil\(v_reference\*/);
});

test('10-percent demand premium cannot compound with a further 15-percent seller markup', () => {
  const cost = 100;
  const demandPremiumBps = 1000;
  const configuredMarkupCapBps = 1500;
  const maxPrice = Math.ceil(cost * (10000 + configuredMarkupCapBps) / 10000);
  const demandReference = Math.min(maxPrice, Math.ceil(cost * (10000 + demandPremiumBps) / 10000));
  const sellerSelected = 999;
  const finalPrice = Math.min(sellerSelected, maxPrice);
  assert.equal(demandReference, 110);
  assert.equal(maxPrice, 115);
  assert.equal(finalPrice, 115);
  assert.ok(finalPrice <= cost * 1.15);
});
