import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const base='https://game-trade-hub-preview.onrender.com';
const suffix=Date.now().toString(36), handle='qa_'+suffix;
let cookie='',id;
async function request(path,method='GET',body,session=cookie,origin=base){
 const r=await fetch(base+'/api'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(session?{Cookie:session}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(60000)});
 const data=await r.json();return {status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
try{
 const meta=await request('/meta');assert.equal(meta.data.storage,'sheets');assert.equal(meta.data.preview,false);console.log('PASS: live Sheets storage enabled');assert.equal(meta.data.servers.length,48);const newest=meta.data.servers.find(s=>s.name==='이세3');assert.ok(newest);console.log('PASS: all 48 servers available, including Ise 3');
 const a=await request('/auth/register','POST',{handle,nickname:'연결검증용 계정',password:randomBytes(24).toString('base64url'),agree:true});assert.equal(a.status,201,JSON.stringify(a.data));cookie=a.cookie;
 const listing={game:'dokkaebi',server:newest.id,kind:'sell',title:'[연결검증] 실제 거래하지 않는 테스트',description:'시트 저장과 공유 조회를 검증한 기록입니다. 검증 후 거래 종료합니다.',quantity:1000,total_price:800,divisible:false,contact_url:'https://open.kakao.com/o/ValidationOnly'};
 const blocked=await request('/listings','POST',listing,cookie,'https://invalid.example');assert.equal(blocked.status,403);
 const created=await request('/listings','POST',listing);assert.equal(created.status,201,JSON.stringify(created.data));id=created.data.id;console.log('PASS: website registration persisted; listing_id='+id);
 const shared=await request('/listings?server='+newest.id,'GET',undefined,'');assert.ok(shared.data.listings.some(l=>l.id===id));console.log('PASS: independent anonymous client sees shared listing');
 const duplicate=await request('/listings','POST',listing);assert.equal(duplicate.status,409,JSON.stringify(duplicate.data));console.log('PASS: duplicate active listing blocked in real Sheet bridge');
 const me=await request('/me');assert.equal(me.data.user.handle,handle);
 const profile=await request('/users/'+handle,'GET',undefined,'');assert.equal(profile.data.user.password_hash,undefined);assert.equal(profile.data.user.recovery_hash,undefined);console.log('PASS: private account fields not exposed');
}finally{
 if(id){const closed=await request('/listings/'+id,'PATCH',{status:'closed'});assert.equal(closed.status,200,JSON.stringify(closed.data));console.log('PASS: test listing closed; retained in Sheet for verification');}
 if(cookie)await request('/auth/logout','POST',{});
}
