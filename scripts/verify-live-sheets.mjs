import assert from 'node:assert/strict';
const base='https://game-trade-hub-preview.onrender.com';
for(const path of ['/api/meta','/api/listings','/api/listings','/api/listings']){
 const start=performance.now();const r=await fetch(base+path,{signal:AbortSignal.timeout(60000)});const data=await r.json();assert.equal(r.status,200);if(path==='/api/meta'){assert.equal(data.auth.kakaoOnly,true);assert.equal(data.servers.length,48);}console.log(JSON.stringify({path,status:r.status,milliseconds:Math.round(performance.now()-start)}));
}
for(const route of ['register','login','recover']){const r=await fetch(base+'/api/auth/'+route,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({handle:'blocked_probe',password:'Cannot create this account!',agree:true})});assert.equal(r.status,403);console.log('PASS: local '+route+' rejected');}
