import test from 'node:test';
import assert from 'node:assert/strict';
import {fromCisaKevCacheRows,toCisaKevCacheRows} from '../lib/cisa-kev-cache.mjs';
const catalog={catalogVersion:'2026.11.26',dateReleased:'2026-11-26T00:00:00.000Z',count:2,validatedCount:2,vulnerabilities:[
 {cveID:'CVE-2026-1234',vendorProject:'Vendor A',product:'Product A',vulnerabilityName:'Remote Code Execution',dateAdded:'2026-11-20',shortDescription:'A validated test vulnerability.',requiredAction:'Apply the vendor update.',dueDate:'2026-12-01',knownRansomwareCampaignUse:'Unknown',forensicTriage:'Yes',cwes:['CWE-94'],nvdUrl:'https://nvd.nist.gov/vuln/detail/CVE-2026-1234'},
 {cveID:'CVE-2025-12345',vendorProject:'Vendor B',product:'Product B',vulnerabilityName:'Privilege Escalation',dateAdded:'2025-10-10',shortDescription:'Another validated vulnerability.',requiredAction:'Follow vendor guidance.',dueDate:'2025-11-01',knownRansomwareCampaignUse:null,forensicTriage:null,cwes:[],nvdUrl:'https://nvd.nist.gov/vuln/detail/CVE-2025-12345'}]};
test('maps validated CISA records into the private cache schema',()=>{
 const rows=toCisaKevCacheRows(catalog,'2026-11-26T12:00:00.000Z','https://www.cisa.gov/known-exploited-vulnerabilities-catalog');
 assert.equal(rows.length,2);assert.equal(rows[0].cve_id,'CVE-2026-1234');assert.equal(rows[0].catalog_version,'2026.11.26');assert.equal(rows[0].observed_at,'2026-11-26T12:00:00.000Z');assert.deepEqual(rows[0].cwes,['CWE-94']);
});
test('reconstructs source-attributed records and sorts by priority (overdue due first)',()=>{
 const rows=toCisaKevCacheRows(catalog,'2026-11-26T12:00:00.000Z','https://www.cisa.gov/known-exploited-vulnerabilities-catalog');
 const result=fromCisaKevCacheRows(rows,50);assert.deepEqual(result.map((item)=>item.cveID),['CVE-2025-12345','CVE-2026-1234']);assert.equal(result[1].requiredAction,'Apply the vendor update.');assert.equal(result[1].nvdUrl,'https://nvd.nist.gov/vuln/detail/CVE-2026-1234');
});
test('rejects malformed or non-HTTPS cached rows',()=>{
 const rows=toCisaKevCacheRows(catalog,'2026-11-26T12:00:00.000Z','https://www.cisa.gov/known-exploited-vulnerabilities-catalog');
 rows.push({...rows[0],cve_id:'NOT-A-CVE'},{...rows[0],source_url:'http://attacker.example/feed'},{...rows[0],date_added:'tomorrow'},{...rows[0],required_action:''});
 assert.equal(fromCisaKevCacheRows(rows,100).length,2);
});
test('caps item count and filters malformed CWE values',()=>{
 const rows=toCisaKevCacheRows(catalog,'2026-11-26T12:00:00.000Z','https://www.cisa.gov/known-exploited-vulnerabilities-catalog');rows[0].cwes=['CWE-94','DROP TABLE','CWE-287'];
 assert.equal(fromCisaKevCacheRows(rows,1).length,1);assert.deepEqual(fromCisaKevCacheRows(rows,2).find((item)=>item.cveID==='CVE-2026-1234').cwes,['CWE-94','CWE-287']);
});
import {isCisaKevCatalogUnchanged} from '../lib/cisa-kev-cache.mjs';
import {readFileSync} from 'node:fs';
const storedMeta={selection_version:2,catalog_version:'2026.11.26',catalog_date_released:'2026-11-26T00:00:00.000Z',catalog_count:2,validated_count:2,cached_records:2};
test('storage guard: identical catalog metadata skips the row rewrite',()=>{
 assert.equal(isCisaKevCatalogUnchanged(storedMeta,catalog,2),true);
});
test('storage guard: any drift or missing field forces a rewrite',()=>{
 assert.equal(isCisaKevCatalogUnchanged({...storedMeta,catalog_version:'2026.12.01'},catalog,2),false);
 assert.equal(isCisaKevCatalogUnchanged({...storedMeta,catalog_count:3},catalog,2),false);
 assert.equal(isCisaKevCatalogUnchanged({...storedMeta,cached_records:1},catalog,2),false);
 assert.equal(isCisaKevCatalogUnchanged(null,catalog,2),false);
 assert.equal(isCisaKevCatalogUnchanged({},catalog,2),false);
 assert.equal(isCisaKevCatalogUnchanged(storedMeta,null,2),false);
 assert.equal(isCisaKevCatalogUnchanged(storedMeta,catalog,0),false);
});
test('storage guard: kev route checks unchanged before the 100-row upsert',()=>{
 const route=readFileSync(new URL('../app/api/cyber/kev/route.ts',import.meta.url),'utf8');
 const guardAt=route.indexOf('isCisaKevCatalogUnchanged(metaRows[0]?.metadata, catalog, rows.length)');
 const writeAt=route.indexOf("cisa_kev_items?on_conflict=cve_id");
 assert.ok(guardAt>0&&writeAt>guardAt,'unchanged check precedes upsert');
 assert.match(route,/if \(!catalogUnchanged\) \{/);
 assert.match(route,/reason: 'catalog_unchanged'/);
});
