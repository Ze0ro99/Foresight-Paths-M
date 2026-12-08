import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStroopsAsPi,
  isMarketplaceUuid,
  normalizeMarketplaceCapabilityManifest,
  parsePiToStroops,
  parseStroops,
  parsePfos,
  formatPfosAsFpo,
  parseCreatorShareBps,
  isPfoMarketplaceSettlementEnabled,
} from '../supabase/functions/agent-workbench/marketplace.mjs';

const manifest={
  execution_mode:'read_only',
  capabilities:['read_cisa_kev','report_generation'],
  input_types:['topic','region'],
  output_types:['plain_report','recommendations'],
  data_sources:['CISA_KEV'],
};

test('accepts only the bounded read-only capability manifest',()=>{
  assert.deepEqual(normalizeMarketplaceCapabilityManifest(manifest),manifest);
  assert.equal(normalizeMarketplaceCapabilityManifest({...manifest,execution_mode:'write'}),null);
  assert.equal(normalizeMarketplaceCapabilityManifest({...manifest,script:'fetch secrets'}),null);
  assert.equal(normalizeMarketplaceCapabilityManifest({...manifest,capabilities:['execute_shell']}),null);
  assert.equal(normalizeMarketplaceCapabilityManifest({...manifest,data_sources:['http://127.0.0.1']}),null);
  assert.equal(normalizeMarketplaceCapabilityManifest({...manifest,output_types:[]}),null);
});

test('parses Pi decimal prices to exact integer stroops without floating point',()=>{
  assert.equal(parsePiToStroops('0'),'0');
  assert.equal(parsePiToStroops('0.0000001'),'1');
  assert.equal(parsePiToStroops('0.1'),'1000000');
  assert.equal(parsePiToStroops('314.159'),'3141590000');
  assert.equal(parsePiToStroops('1.0000000'),'10000000');
  assert.equal(parsePiToStroops('0.00000001'),null);
  assert.equal(parsePiToStroops('-1'),null);
  assert.equal(parsePiToStroops('1e-7'),null);
  assert.equal(parsePiToStroops('01.0'),null);
  assert.equal(parsePiToStroops('922337203685.4775808'),null);
});

test('validates integer stroops and formats Pi values losslessly',()=>{
  assert.equal(parseStroops('1'),'1');
  assert.equal(parseStroops('9223372036854775807'),'9223372036854775807');
  assert.equal(parseStroops('9223372036854775808'),null);
  assert.equal(parseStroops('1.0'),null);
  assert.equal(formatStroopsAsPi('0'),'0');
  assert.equal(formatStroopsAsPi('1'),'0.0000001');
  assert.equal(formatStroopsAsPi('10000000'),'1');
  assert.equal(formatStroopsAsPi('10010000'),'1.001');
  assert.equal(formatStroopsAsPi('invalid'),null);
});

test('validates UUIDs used for listing identities and idempotency keys',()=>{
  assert.equal(isMarketplaceUuid('11111111-1111-4111-8111-111111111111'),true);
  assert.equal(isMarketplaceUuid('not-a-uuid'),false);
  assert.equal(isMarketplaceUuid('00000000-0000-0000-0000-000000000000'),false);
});

test('allows only the two additional official-source identifiers for read-only agent listings',()=> {
  const who = { ...manifest, capabilities:['read_news','report_generation'], data_sources:['WHO_DON'] };
  const cneos = { ...manifest, capabilities:['read_news','report_generation'], data_sources:['NASA_CNEOS_FIREBALLS'] };
  assert.deepEqual(normalizeMarketplaceCapabilityManifest(who), who);
  assert.deepEqual(normalizeMarketplaceCapabilityManifest(cneos), cneos);
  assert.equal(normalizeMarketplaceCapabilityManifest({ ...manifest, data_sources:['PRIVATE_ENDPOINT'] }), null);
});


test('parses internal PFO listing prices as bounded positive integers',()=>{
  assert.equal(parsePfos('1'),'1');
  assert.equal(parsePfos('10000'),'10000');
  assert.equal(parsePfos('0'),null);
  assert.equal(parsePfos('1.0'),null);
  assert.equal(parsePfos('01'),null);
  assert.equal(parsePfos('9223372036854775808'),null);
  assert.equal(formatPfosAsFpo('10000'),'1');
  assert.equal(formatPfosAsFpo('10001'),'1.0001');
  assert.equal(formatPfosAsFpo('invalid'),null);
});

test('accepts creator share only as an integer percentage and converts it to basis points',()=>{
  assert.equal(parseCreatorShareBps(70),7000);
  assert.equal(parseCreatorShareBps(0),0);
  assert.equal(parseCreatorShareBps(100),10000);
  assert.equal(parseCreatorShareBps(70.5),null);
  assert.equal(parseCreatorShareBps(-1),null);
  assert.equal(parseCreatorShareBps(101),null);
  assert.equal(parseCreatorShareBps('70'),null);
});


test('PFO marketplace settlement is explicitly opt-in and fails closed by default', () => {
  assert.equal(isPfoMarketplaceSettlementEnabled(undefined), false);
  assert.equal(isPfoMarketplaceSettlementEnabled(null), false);
  assert.equal(isPfoMarketplaceSettlementEnabled(''), false);
  assert.equal(isPfoMarketplaceSettlementEnabled('false'), false);
  assert.equal(isPfoMarketplaceSettlementEnabled('TRUE'), false);
  assert.equal(isPfoMarketplaceSettlementEnabled('true '), false);
  assert.equal(isPfoMarketplaceSettlementEnabled(true), false);
  assert.equal(isPfoMarketplaceSettlementEnabled('true'), true);
});
