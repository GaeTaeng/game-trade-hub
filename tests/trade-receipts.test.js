import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createSheetsApi} from '../src/sheets-api.js';
import {hash} from '../src/domain.js';
test('actual Sheet trade transitions require both parties and publish symmetric private-safe receipts',async()=>{
 const tables=Object.fromEntries(['users','sessions','listings','trades','favorites','reports'].map(t=>[t,new Map()]));
 for(const [id,handle]of[['a','seller'],['b','buyer'],['c','stranger']]){
  tables.users.set(id,{id,handle,nickname:handle,kakao_subject:'private-'+id,password_hash:'private',created_at:'2026-12-01T00:00:00Z'});
  tables.sessions.set(hash(id),{id:hash(id),user_id:id,expires_at:new Date(Date.now()+60000).toISOString()});
 }
 const listingId='00000000-0000-4000-8000-000000000001';
 tables.listings.set(listingId,{id:listingId,owner_id:'a',game_id:'dokkaebi',server_id:48,kind:'sell',title:'private trade title',description:'private description',quantity:1000,total_price:800,divisible:false,status:'active',expires_at:new Date(Date.now()+60000).toISOString(),updated_at:new Date().toISOString(),applied_trade_ids:'[]'});
 const source=await readFile(new URL('../integrations/google-sheets/Code.gs',import.meta.url),'utf8');
 const operation=new Function('fakeRows','fakePut',source+"\nrows_=fakeRows;put_=fakePut;return operation_;")(
  t=>[...tables[t].values()].map((data,i)=>({row:i+2,data:structuredClone(data)})),
  (t,data)=>{tables[t].set(data.id,structuredClone(data));return data;}
 );
 const bridge=async(action,table,r={})=>operation({action,table,...r});
 const app=http.createServer(createSheetsApi({APP_ORIGIN:'http://receipt.test'},{bridge}));await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
 async function req(path,method='GET',body,who=''){
  const r=await fetch(base+'/api'+path,{method,headers:{Origin:'http://receipt.test','Content-Type':'application/json',...(who?{Cookie:'sid='+who}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};
 }
 try{
  assert.equal((await req('/listings/'+listingId+'/trades','POST',{quantity:1000},'a')).status,400);
  const made=await req('/listings/'+listingId+'/trades','POST',{quantity:1000},'b');assert.equal(made.status,201);const id=made.data.id,path='/trades/'+id+'/action';
  assert.equal((await req('/listings/'+listingId+'/trades','POST',{quantity:1000},'b')).status,409);
  assert.equal((await req(path,'POST',{action:'accept'},'b')).status,409);assert.equal((await req(path,'POST',{action:'accept'},'c')).status,403);
  assert.equal((await req(path,'POST',{action:'accept'},'a')).status,200);
  assert.equal((await req(path,'POST',{action:'confirm',requester_confirmed:true},'a')).status,200);
  assert.equal((await req('/users/seller')).data.history.total,0);
  assert.equal((await req('/users/buyer')).data.history.total,0);
  assert.equal((await req(path,'POST',{action:'confirm'},'b')).status,200);
  const seller=(await req('/users/seller')).data,buyer=(await req('/users/buyer')).data;
  assert.equal(seller.history.records[0].counterparty.handle,'buyer');assert.equal(buyer.history.records[0].counterparty.handle,'seller');
  assert.equal(seller.history.records[0].id,buyer.history.records[0].id);assert.ok(seller.history.records[0].completed_at);
  assert.equal(seller.stats.confirmed,1);assert.equal(seller.stats.partners,1);assert.equal(JSON.stringify(seller.history).includes('private'),false);
  const stored=tables.trades.get(id),finished=stored.completed_at;assert.ok(stored.owner_confirmed_at);assert.ok(stored.requester_confirmed_at);
  assert.equal((await req(path,'POST',{action:'confirm'},'a')).status,200);assert.equal(tables.listings.get(listingId).quantity,0);assert.equal(tables.trades.get(id).completed_at,finished);
  assert.throws(()=>operation({action:'put',table:'trades',data:{...stored,requester_id:'c'}}),/변경할 수 없습니다/);
  const mine=await req('/trades','GET',undefined,'a');assert.equal(mine.data.trades[0].counterparty.handle,'buyer');
  assert.equal((await req(path,'POST',{action:'dispute'},'b')).status,200);
  assert.equal((await req('/users/seller')).data.history.total,0);assert.equal((await req('/users/buyer')).data.stats.confirmed,0);
 }finally{await new Promise(r=>app.close(r));}
});
