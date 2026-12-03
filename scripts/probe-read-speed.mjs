const base='https://game-trade-hub-preview.onrender.com';
for(const path of ['/api/meta','/api/listings','/api/listings','/api/listings']){
 const start=performance.now();const r=await fetch(base+path,{signal:AbortSignal.timeout(60000)});await r.text();console.log(JSON.stringify({path,status:r.status,milliseconds:Math.round(performance.now()-start)}));
}
