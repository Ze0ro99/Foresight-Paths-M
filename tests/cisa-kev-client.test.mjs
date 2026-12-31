import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchCisaKevPayload,resetCisaKevClientCacheForTests,CISA_KEV_CLIENT_TTL_MS} from '../lib/cisa-kev-client.mjs';
const okPayload={status:'ok',vulnerabilities:[{cveID:'CVE-2026-1234'}]};
function countingFetch(counter,payload=okPayload,ok=true){
 return async()=>{counter.calls+=1;return{ok,json:async()=>payload};};
}
test('concurrent portal panels share one in-flight request',async()=>{
 resetCisaKevClientCacheForTests();const counter={calls:0};
 const [a,b]=await Promise.all([
  fetchCisaKevPayload({fetchImpl:countingFetch(counter),nowMs:1000}),
  fetchCisaKevPayload({fetchImpl:countingFetch(counter),nowMs:1000}),
 ]);
 assert.equal(counter.calls,1);assert.equal(a,b);
});
test('payload is reused within TTL and refetched after it or when forced',async()=>{
 resetCisaKevClientCacheForTests();const counter={calls:0};
 await fetchCisaKevPayload({fetchImpl:countingFetch(counter),nowMs:1000});
 await fetchCisaKevPayload({fetchImpl:countingFetch(counter),nowMs:1000+CISA_KEV_CLIENT_TTL_MS-1});
 assert.equal(counter.calls,1);
 await fetchCisaKevPayload({fetchImpl:countingFetch(counter),nowMs:1000+CISA_KEV_CLIENT_TTL_MS+1});
 assert.equal(counter.calls,2);
 await fetchCisaKevPayload({force:true,fetchImpl:countingFetch(counter),nowMs:1000+CISA_KEV_CLIENT_TTL_MS+2});
 assert.equal(counter.calls,3);
});
test('failures are never cached',async()=>{
 resetCisaKevClientCacheForTests();const counter={calls:0};
 await assert.rejects(fetchCisaKevPayload({fetchImpl:countingFetch(counter,{status:'unavailable'},false),nowMs:1000}));
 const payload=await fetchCisaKevPayload({fetchImpl:countingFetch(counter),nowMs:2000});
 assert.equal(payload.status,'ok');assert.equal(counter.calls,2);
});
