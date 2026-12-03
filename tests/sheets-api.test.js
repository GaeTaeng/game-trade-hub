import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createSheetsApi} from '../src/sheets-api.js';
import {HttpError,hash} from '../src/domain.js';
test('shared sheet API stores submissions, shares public listings and protects private records',async()=>{
 const tables=Object.fromEntries(['users','sessions','listings','trades','reports','favorites'].map(t=>[t,new Map()]));
 const bridge=async(action,table,r={})=>{
  const data=tables[table];if(action==='sessionUser'){const s=data.get(r.id);return structuredClone(s&&tables.users.get(s.user_id)||null);}if(action==='list')return structuredClone([...data.values()]);if(action==='get')return structuredClone(data.get(r.id)||null);
  if(action==='remove'){data.delete(r.id);return {ok:true};}
  if(['put','listingSave'].includes(action)){
   if(table==='users'&&[...data.values()].some(x=>x.id!==r.data.id&&x.handle===r.data.handle))throw new HttpError(409,'이미 등록된 아이디입니다.');
   if(table==='listings'&&r.data.status==='active'&&[...data.values()].some(x=>x.id!==r.data.id&&x.owner_id===r.data.owner_id&&x.server_id===r.data.server_id&&x.status==='active'))throw new HttpError(409,'서버별 활성 매물 1개');
   data.set(r.data.id,structuredClone(r.data));return r.data;
  }throw Error('Unexpected bridge operation');
 };
 const app=http.createServer(createSheetsApi({APP_ORIGIN:'http://sheets.test'},{bridge}));await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
 async function req(path,method='GET',body,cookie,origin='http://sheets.test'){const r=await fetch(base+'/api'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
 try{
 const a={cookie:'sid=seller'},b={cookie:'sid=buyer'};
 for(const [raw,id,handle]of[['seller','seller-id','sheet_seller'],['buyer','buyer-id','sheet_buyer']]){tables.users.set(id,{id,handle,nickname:handle,role:'member',kakao_subject:'kakao-'+id});tables.sessions.set(hash(raw),{id:hash(raw),user_id:id,expires_at:new Date(Date.now()+60000).toISOString()});}
 for(const route of ['/auth/register','/auth/login','/auth/recover'])assert.equal((await req(route,'POST',{handle:'blocked',password:'Anything12345!',agree:true})).status,403);
 const listing={game:'dokkaebi',server:1,kind:'sell',title:'시트에 저장할 금전',description:'공용 목록 확인',quantity:30000,total_price:24000,divisible:true,contact_url:'https://open.kakao.com/o/testing'};
 assert.equal((await req('/listings','POST',listing,a.cookie,'https://evil.test')).status,403);
 assert.equal(tables.listings.size,0);
 const created=await req('/listings','POST',listing,a.cookie);assert.equal(created.status,201);assert.equal(tables.listings.size,1);
 assert.equal((await req('/listings','POST',listing,a.cookie)).status,409);
 const publicList=await req('/listings');assert.equal(publicList.data.total,1);assert.equal(publicList.data.listings[0].title,listing.title);assert.equal(publicList.data.listings[0].applied_trade_ids,undefined);
 const other=await req('/listings/'+created.data.id,'GET',null,b.cookie);assert.equal(other.data.listing.total_price,24000);
 assert.equal((await req('/listings/'+created.data.id,'PATCH',{status:'closed'},b.cookie)).status,403);
 const profile=await req('/users/sheet_seller');assert.equal(profile.data.user.password_hash,undefined);assert.equal(profile.data.user.recovery_hash,undefined);
 assert.equal((await req('/me','GET',null,a.cookie)).data.user.role,'member');
 const meta=await req('/meta');assert.equal(meta.data.storage,'sheets');assert.equal(meta.data.preview,false);
 assert.equal(meta.data.servers.length,48);assert.equal(new Set(meta.data.servers.map(s=>s.id)).size,48);assert.equal(new Set(meta.data.servers.map(s=>s.name)).size,48);
 assert.deepEqual(meta.data.servers.filter(s=>s.id<=6).sort((a,b)=>a.id-b.id).map(s=>s.name),['백운1','해월1','유희1','묘롱1','복분1','아산1']);
 for(const name of ['몽련3','무이2','이세3']){const server=meta.data.servers.find(s=>s.name===name);assert.ok(server);const made=await req('/listings','POST',{...listing,server:server.id},a.cookie);assert.equal(made.status,201);const filtered=await req('/listings?server='+server.id);assert.equal(filtered.data.listings[0].server_name,name);assert.equal(filtered.data.total,1);assert.equal((await req('/listings/'+made.data.id,'PATCH',{status:'closed'},a.cookie)).status,200);}
 assert.equal((await req('/listings','POST',{...listing,server:99999},a.cookie)).status,400);
 assert.equal((await req('/admin/reports','GET',null,b.cookie)).status,403);
 assert.equal((await req('/listings','POST',{...listing,server:2,contact_url:'https://evil.test'},a.cookie)).status,400);
 assert.equal((await req('/auth/logout','POST',{},a.cookie)).status,200);
 assert.equal((await req('/me','GET',null,a.cookie)).data.user,null);
 }finally{await new Promise(r=>app.close(r));}
});
