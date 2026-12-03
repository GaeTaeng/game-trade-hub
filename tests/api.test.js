import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/server.js';
import {migrate} from '../src/db.js';
test('real Postgres API, ownership, sessions, trades and moderation',{skip:!process.env.DATABASE_URL},async t=>{
 const instance=await createApp({DATABASE_URL:process.env.DATABASE_URL,NODE_ENV:'test',APP_ORIGIN:'http://test.local',PUBLIC_BETA:'true'});
 await instance.pool.query('TRUNCATE users CASCADE');
 await new Promise(r=>instance.app.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+instance.app.address().port;
 async function request(path,method='GET',body,cookie,origin='http://test.local'){
  const r=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 let a,b,c,lid,tid,server,meta,recovery;
 try{
 await t.test('database migration can be repeated',async()=>{await migrate(instance.pool);assert.equal((await request('/meta')).status,200);meta=(await request('/meta')).data;server=meta.servers[0].id;assert.equal(meta.ads,null);assert.equal(meta.games[0].slug,'dokkaebi');});
 await t.test('registration and explicit privacy agreement',async()=>{
  assert.equal((await request('/auth/register','POST',{handle:'seller_1',nickname:'판매자',password:'Seller password 123!'})).status,400);
  a=await request('/auth/register','POST',{handle:'seller_1',nickname:'판매자',password:'Seller password 123!',agree:true});
  b=await request('/auth/register','POST',{handle:'buyer_1',nickname:'구매자',password:'Buyer password 123!',agree:true});
  c=await request('/auth/register','POST',{handle:'buyer_2',nickname:'구매자2',password:'Second buyer password!',agree:true});
  assert.equal(a.status,201);assert.ok(a.cookie);assert.ok(a.data.recovery);recovery=a.data.recovery;
 });
 await t.test('session records contain no raw token and no private fields leak',async()=>{const m=await request('/me','GET',null,a.cookie);assert.equal(m.data.user.handle,'seller_1');assert.equal(m.data.user.password_hash,undefined);const s=(await instance.pool.query('SELECT token_hash FROM sessions')).rows;assert.ok(s.every(x=>x.token_hash.length===64));});
 await t.test('cross-origin writes and unauthenticated creation blocked',async()=>{assert.equal((await request('/listings','POST',{},a.cookie,'https://evil.test')).status,403);assert.equal((await request('/listings','POST',{})).status,401);});
 const listing=()=>({game:'dokkaebi',server,kind:'sell',title:'사냥 금전 3만 팝니다',description:'테스트 매물입니다.',quantity:30000,total_price:24000,divisible:true,contact_url:'https://open.kakao.com/o/testing'});
 await t.test('persist listing and public detail',async()=>{const r=await request('/listings','POST',listing(),a.cookie);assert.equal(r.status,201);lid=r.data.id;const d=await request('/listings/'+lid);assert.equal(d.data.listing.total_price,24000);assert.equal(d.data.stats.confirmed,0);});
 await t.test('duplicate active listing is rejected even through direct API',async()=>{assert.equal((await request('/listings','POST',listing(),a.cookie)).status,409);});
 await t.test('filter listing by game, server and kind',async()=>{const r=await request('/listings?game=dokkaebi&server='+server+'&kind=sell');assert.equal(r.data.total,1);assert.equal((await request('/listings?kind=buy')).data.total,0);});
 await t.test('cannot modify another listing or escalate roles',async()=>{assert.equal((await request('/listings/'+lid,'PATCH',{status:'closed'},b.cookie)).status,403);await request('/me','PATCH',{nickname:'판매자',bio:'자기 소개',role:'admin'},a.cookie);assert.equal((await request('/me','GET',null,a.cookie)).data.user.role,'member');assert.equal((await request('/admin/reports','GET',null,a.cookie)).status,403);});
 await t.test('reject self trade, oversize and duplicate pending requests',async()=>{assert.equal((await request('/listings/'+lid+'/trades','POST',{quantity:10000},a.cookie)).status,400);assert.equal((await request('/listings/'+lid+'/trades','POST',{quantity:40000},b.cookie)).status,400);const r=await request('/listings/'+lid+'/trades','POST',{quantity:10000},b.cookie);assert.equal(r.status,201);tid=r.data.id;assert.equal((await request('/listings/'+lid+'/trades','POST',{quantity:10000},b.cookie)).status,409);});
 await t.test('only owner accepts; cannot confirm unaccepted request',async()=>{assert.equal((await request('/trades/'+tid+'/action','POST',{action:'confirm'},b.cookie)).status,409);assert.equal((await request('/trades/'+tid+'/action','POST',{action:'accept'},b.cookie)).status,409);assert.equal((await request('/trades/'+tid+'/action','POST',{action:'accept'},a.cookie)).status,200);});
 await t.test('third account cannot see or update private trade',async()=>{assert.equal((await request('/trades','GET',null,c.cookie)).data.trades.length,0);assert.equal((await request('/trades/'+tid+'/action','POST',{action:'confirm'},c.cookie)).status,403);});
 await t.test('one-sided confirmation does not count; both sides count exactly once',async()=>{
  await request('/trades/'+tid+'/action','POST',{action:'confirm'},a.cookie);
  assert.equal((await request('/users/seller_1')).data.stats.confirmed,0);
  assert.equal((await request('/trades/'+tid+'/action','POST',{action:'confirm'},b.cookie)).status,200);
  await Promise.all([request('/trades/'+tid+'/action','POST',{action:'confirm'},a.cookie),request('/trades/'+tid+'/action','POST',{action:'confirm'},b.cookie)]);
  const p=(await request('/users/seller_1')).data;assert.equal(p.stats.confirmed,1);assert.equal(p.stats.partners,1);
  assert.equal((await request('/listings/'+lid)).data.listing.quantity,20000);
 });
 await t.test('overlapping accepted trades cannot overspend remaining quantity',async()=>{
  const x=await request('/listings/'+lid+'/trades','POST',{quantity:20000},b.cookie),y=await request('/listings/'+lid+'/trades','POST',{quantity:20000},c.cookie);
  for(const z of [x,y])await request('/trades/'+z.data.id+'/action','POST',{action:'accept'},a.cookie);
  await request('/trades/'+x.data.id+'/action','POST',{action:'confirm'},a.cookie);
  await request('/trades/'+y.data.id+'/action','POST',{action:'confirm'},a.cookie);
  const results=await Promise.all([request('/trades/'+x.data.id+'/action','POST',{action:'confirm'},b.cookie),request('/trades/'+y.data.id+'/action','POST',{action:'confirm'},c.cookie)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  assert.equal((await request('/listings/'+lid)).data.listing.quantity,0);
 });
 await t.test('favorites are per-account; report cannot be resolved by a member',async()=>{assert.equal((await request('/favorites/'+lid,'POST',{},b.cookie)).data.saved,true);assert.equal((await request('/me/favorites','GET',null,c.cookie)).data.listings.length,0);assert.equal((await request('/reports','POST',{listing_id:lid,reason:'테스트',detail:'테스트 신고 접수입니다.'},b.cookie)).status,201);const report=(await instance.pool.query('SELECT id FROM reports LIMIT 1')).rows[0];assert.equal((await request('/admin/reports/'+report.id+'/resolve','POST',{action:'hide',resolution:'테스트 숨김 처리'},a.cookie)).status,403);});
 await t.test('admin actions persist reasons and remove public listing',async()=>{await instance.pool.query("UPDATE users SET role='admin' WHERE handle='seller_1'");const d=await request('/admin/reports','GET',null,a.cookie);assert.equal(d.status,200);assert.equal((await request('/admin/reports/'+d.data.reports[0].id+'/resolve','POST',{action:'hide',resolution:'테스트 신고를 확인하여 숨깁니다.'},a.cookie)).status,200);assert.equal((await request('/listings/'+lid)).status,404);assert.ok((await instance.pool.query('SELECT * FROM audit_logs')).rowCount>0);});
 await t.test('recovery rotates code and invalidates all old sessions',async()=>{const recovered=await request('/auth/recover','POST',{handle:'seller_1',recovery,password:'Updated seller password!'});assert.equal(recovered.status,200);assert.notEqual(recovered.data.recovery,recovery);assert.equal((await request('/me','GET',null,a.cookie)).data.user,null);assert.equal((await request('/auth/recover','POST',{handle:'seller_1',recovery,password:'Another updated password!'})).status,401);assert.equal((await request('/auth/login','POST',{handle:'seller_1',password:'Updated seller password!'})).status,200);});
 await t.test('suspension invalidates an existing session and blocks login',async()=>{const admin=await request('/auth/login','POST',{handle:'seller_1',password:'Updated seller password!'});assert.equal(admin.status,200);const result=await request('/admin/users/'+c.data.user.id+'/suspend','POST',{reason:'접근 제한 테스트입니다.'},admin.cookie);assert.equal(result.status,200);assert.equal((await request('/me','GET',null,c.cookie)).data.user,null);assert.equal((await request('/auth/login','POST',{handle:'buyer_2',password:'Second buyer password!'})).status,401);});
 }finally{await instance.close();}
});
