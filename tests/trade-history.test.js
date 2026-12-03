import test from 'node:test';
import assert from 'node:assert/strict';
import {publicTradeHistory} from '../src/trade-history.js';
const users=[{id:'a',handle:'seller',nickname:'판매자',created_at:'2026-12-01T00:00:00Z',password_hash:'private'},{id:'b',handle:'buyer',nickname:'구매자',created_at:'2026-12-02T00:00:00Z',kakao_subject:'private'},{id:'c',handle:'other',nickname:'다른 도사'}];
const listing={id:'listing',game_id:'dokkaebi',server_id:1,title:'private title',contact_url:'private link'};
const trade={id:'receipt',owner_id:'a',requester_id:'b',listing_id:'listing',kind:'sell',game_id:'dokkaebi',server_id:48,status:'completed',owner_confirmed:true,requester_confirmed:true,completed_at:'2026-12-03T07:00:00Z',price:999999,quantity:123456,owner_name:'private name',description:'private description'};
test('mutual profile receipts mirror parties, preserve server snapshot and exclude private fields',()=>{
 const a=publicTradeHistory({trades:[trade],users,listings:[listing],userId:'a'}),b=publicTradeHistory({trades:[trade],users,listings:[listing],userId:'b'});
 assert.deepEqual(a.stats,{confirmed:1,partners:1});assert.deepEqual(b.stats,a.stats);
 assert.equal(a.history.records[0].counterparty.handle,'buyer');assert.equal(b.history.records[0].counterparty.handle,'seller');
 assert.equal(a.history.records[0].direction,'sell');assert.equal(b.history.records[0].direction,'buy');
 assert.equal(a.history.records[0].server_name,'이세3');assert.equal(a.history.records[0].id,b.history.records[0].id);
 for(const key of ['price','quantity','owner_id','requester_id','title','contact_url','owner_name','description','password_hash','kakao_subject'])assert.equal(JSON.stringify(a).includes('"'+key+'"'),false,key);
 assert.equal(JSON.stringify(a).includes('private'),false);
});
test('only both-confirmed completed non-self unique receipts contribute to trust counts',()=>{
 const invalid=['requested','accepted','cancelled','disputed','void'].map((status,i)=>({...trade,id:'invalid'+i,status}));
 const all=[trade,{...trade},...invalid,{...trade,id:'self',requester_id:'a'},{...trade,id:'one-sided',requester_confirmed:false},{...trade,id:'unrelated',owner_id:'c',requester_id:'b'}];
 const d=publicTradeHistory({trades:all,users,listings:[listing],userId:'a'});assert.equal(d.stats.confirmed,1);assert.equal(d.history.total,1);
});
test('repeat partners are counted separately from receipt count, pagination and missing profiles stay safe',()=>{
 const trades=Array.from({length:23},(_,i)=>({...trade,id:'receipt-'+i,requester_id:i===22?'c':'b',completed_at:new Date(Date.UTC(2026,11,3,0,i)).toISOString()}));
 const first=publicTradeHistory({trades,users,listings:[listing],userId:'a'}),second=publicTradeHistory({trades,users,listings:[listing],userId:'a',page:2});
 assert.deepEqual(first.stats,{confirmed:23,partners:2});assert.equal(first.history.records.length,20);assert.equal(second.history.records.length,3);assert.equal(second.history.records[0].partner_trades,22);
 assert.equal(new Set([...first.history.records,...second.history.records].map(x=>x.id)).size,23);
 const missing=publicTradeHistory({trades:[{...trade,completed_at:undefined}],users:[users[0]],listings:[listing],userId:'a'}).history.records[0];
 assert.equal(missing.counterparty,null);assert.equal(missing.completed_at,null);
});
