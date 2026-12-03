import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadCache} from '../src/read-cache.js';
test('shared reads deduplicate, expire, and do not restore stale data after a write',async()=>{
 let now=100,n=0;const cache=createReadCache({ttl:15,now:()=>now});
 const load=async()=>{n++;return {n};};const first=await Promise.all([cache.read('list',load),cache.read('list',load),cache.read('list',load)]);assert.equal(n,1);
 first[0].n=99;assert.equal((await cache.read('list',load)).n,1);
 now=116;assert.equal((await cache.read('list',load)).n,2);
 let release;const blocked=cache.read('other',()=>new Promise(r=>{release=r;}));await Promise.resolve();cache.invalidate();release('stale');await blocked;
 assert.equal(await cache.read('other',async()=>'fresh'),'fresh');
 assert.equal((await cache.read('list',load)).n,3);
 await cache.read('list',load,{fresh:true});assert.equal(n,4);
});

test('expired public snapshots can render immediately while refreshing; private entries are not served stale',async()=>{
 let now=0;const c=createReadCache({ttl:10,stale:20,now:()=>now});await c.read('all:listings',async()=>1);
 await c.read('auth:member',async()=>2);c.invalidate(['auth:']);assert.equal(await c.read('all:listings',async()=>99),1);
 now=11;let release;assert.equal(await c.read('all:listings',()=>new Promise(r=>{release=r;}),{staleWhileRevalidate:true}),1);
 release(3);await c.read('all:listings',async()=>4);assert.equal(await c.read('all:listings',async()=>5),3);
 now=42;assert.equal(await c.read('all:listings',async()=>6,{staleWhileRevalidate:true}),6);
});
