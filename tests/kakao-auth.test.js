import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createSheetsApi} from '../src/sheets-api.js';
import {hash,HttpError} from '../src/domain.js';
test('Kakao login binds browser state, creates one identity, and safely links existing accounts',async()=>{
 const tables=Object.fromEntries(['users','sessions','listings','trades','favorites','reports'].map(t=>[t,new Map()]));
 const bridge=async(action,table,r={})=>{
  const rows=tables[table];
  if(action==='get')return structuredClone(rows.get(r.id)||null);
  if(action==='list')return structuredClone([...rows.values()]);
  if(action==='remove'){rows.delete(r.id);return {};}
  if(action==='put'){rows.set(r.data.id,structuredClone(r.data));return r.data;}
  if(action==='oauthConsume'){const old=rows.get(r.id);if(!old||old.browser_hash!==r.browser_hash||Date.parse(old.expires_at)<=Date.now())throw new HttpError(400,'expired');rows.delete(r.id);return old;}
  if(action==='kakaoUser'){
   const existing=[...rows.values()].find(x=>x.kakao_subject===r.subject);
   if(r.target_user_id){const target=rows.get(r.target_user_id);if(existing&&existing.id!==target.id||target.kakao_subject&&target.kakao_subject!==r.subject)throw new HttpError(409,'already linked');const u={...target,kakao_subject:r.subject};rows.set(u.id,u);return u;}
   if(existing){if(existing.suspended_at)throw new HttpError(403,'suspended');return existing;}
   const u={...r.data,kakao_subject:r.subject};rows.set(u.id,u);return u;
  }throw Error('unexpected action '+action);
 };
 const calls=[];
 const kakaoFetch=async(url,options)=>{
  calls.push(url);if(url.endsWith('/oauth/token')){assert.equal(options.body.get('client_secret'),'test-secret');assert.equal(options.body.get('redirect_uri'),'http://kakao.test/api/auth/kakao/callback');return Response.json({access_token:'mock-'+options.body.get('code')});}
  assert.equal(url,'https://kapi.kakao.com/v2/user/me');const id=options.headers.Authorization.endsWith('second')?9002:9001;return Response.json({id,kakao_account:{email:'not-saved@example.test',profile:{nickname:'not saved'}}});
 };
 const app=http.createServer(createSheetsApi({APP_ORIGIN:'http://kakao.test',KAKAO_LOGIN_ENABLED:'true',KAKAO_REST_API_KEY:'test-client',KAKAO_CLIENT_SECRET:'test-secret'},{bridge,kakaoFetch}));
 await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
 async function req(path,method='GET',body,cookie='',origin='http://kakao.test'){
  const r=await fetch(base+'/api'+path,{method,redirect:'manual',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():null,cookies:r.headers.getSetCookie(),location:r.headers.get('location')};
 }
 async function start(cookie='',link=false){const r=await req('/auth/kakao/start','POST',{agree:true,link},cookie);assert.equal(r.status,200,JSON.stringify(r.data));const u=new URL(r.data.url);assert.equal(u.origin,'https://kauth.kakao.com');assert.equal(u.searchParams.get('scope'),null);return {state:u.searchParams.get('state'),cookie:r.cookies[0].split(';')[0]};}
 const callback=(flow,code='first',extra='')=>req('/auth/kakao/callback?state='+flow.state+'&code='+code,'GET',undefined,flow.cookie+(extra?'; '+extra:''));
 try{
  assert.equal((await req('/meta')).data.auth.kakao,true);
  assert.equal((await req('/auth/kakao/start','POST',{})).status,400);
  assert.equal((await req('/auth/kakao/start','POST',{agree:true},'','https://evil.test')).status,403);
  const first=await start();
  assert.match((await req('/auth/kakao/callback?state='+first.state+'&code=first')).location,/kakao_failed/);assert.equal(calls.length,0);
  const logged=await callback(first);assert.equal(logged.location,'/me?auth=kakao_login');const sid=logged.cookies.find(x=>x.startsWith('sid=')).split(';')[0];assert.ok(logged.cookies.some(x=>x.startsWith('kakao_flow=;')));
  const user=(await req('/me','GET',undefined,sid)).data.user;assert.equal(user.kakao_linked,true);assert.equal(tables.users.size,1);assert.equal(JSON.stringify([...tables.users.values()]).includes('not-saved'),false);
  assert.equal((await callback(first)).location,'/?auth_error=kakao_failed');assert.equal(calls.length,2);
  const repeat=await callback(await start());assert.equal(repeat.location,'/me?auth=kakao_login');assert.equal(tables.users.size,1);
  const cancelled=await start();assert.equal((await req('/auth/kakao/callback?state='+cancelled.state+'&error=access_denied','GET',undefined,cancelled.cookie)).location,'/?auth_error=kakao_cancelled');
  const expired=await start();tables.sessions.get('oauth_'+hash(expired.state)).expires_at='2000-01-01T00:00:00Z';assert.equal((await callback(expired)).location,'/?auth_error=kakao_failed');
  const local=await req('/auth/register','POST',{handle:'existing_user',nickname:'기존 도사',password:'Local account password!',agree:true});const localSid=local.cookies[0].split(';')[0],localUser=(await req('/me','GET',undefined,localSid)).data.user;
  const conflict=await start(localSid,true);assert.equal((await callback(conflict,'first',localSid)).location,'/?auth_error=kakao_failed');
  const link=await start(localSid,true);assert.equal((await callback(link,'second',localSid)).location,'/me?auth=kakao_linked');assert.equal((await req('/me','GET',undefined,localSid)).data.user.id,localUser.id);
  const profile=await req('/users/existing_user');assert.equal(profile.data.user.kakao_subject,undefined);assert.equal(profile.data.user.password_hash,undefined);
  const stored=[...tables.users.values()].find(u=>u.id===user.id);stored.suspended_at=new Date().toISOString();
  assert.equal((await callback(await start())).location,'/?auth_error=kakao_failed');
 }finally{await new Promise(r=>app.close(r));}
});
