import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createSheetsApi} from '../src/sheets-api.js';
test('metadata avoids Sheets and shared public reads skip auth and coalesce into one call',async()=>{
 let calls=0;
 const bridge=async(action,table)=>{assert.equal(action,'list');assert.equal(table,'listings');calls++;await new Promise(r=>setTimeout(r,15));return [];};
 const app=http.createServer(createSheetsApi({APP_ORIGIN:'http://perf.test'},{bridge}));await new Promise(r=>app.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.address().port;
 try{
  const meta=await(await fetch(base+'/api/meta')).json();assert.equal(calls,0);assert.equal(meta.auth.kakaoOnly,true);
  await Promise.all(Array.from({length:4},()=>fetch(base+'/api/listings',{headers:{Cookie:'sid=irrelevant-on-public-read'}}).then(r=>r.json())));
  assert.equal(calls,1);await fetch(base+'/api/listings?q=another');assert.equal(calls,1);
  for(const path of ['register','login','recover']){const r=await fetch(base+'/api/auth/'+path,{method:'POST',headers:{Origin:'http://perf.test','Content-Type':'application/json'},body:JSON.stringify({handle:'injected',password:'invalid'})});assert.equal(r.status,403);}
  assert.equal(calls,1);
 }finally{await new Promise(r=>app.close(r));}
});
