import test from 'node:test';
import assert from 'node:assert/strict';
import {createPreview} from '../src/preview-server.js';
import {demoApi} from '../public/demo.js';
test('preview has no database and rejects every shared write endpoint',async()=>{
 const server=await createPreview();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 try{const health=await(await fetch(base+'/healthz')).json();assert.equal(health.database,false);assert.equal(health.writable,false);
 for(const method of ['POST','PUT','PATCH','DELETE']){const r=await fetch(base+'/api/listings',{method,body:'{"spam":true}'});assert.equal(r.status,405);}
 assert.equal((await fetch(base+'/api/listings')).status,404);
 assert.equal((await(await fetch(base+'/preview-config.js')).text()).includes('true'),true);
 assert.equal((await fetch(base+'/new')).status,200);
 }finally{await new Promise(r=>server.close(r));}
});
test('browser demo enforces one active listing per account and server and simulates both parties',async()=>{
 const post=(p,b)=>demoApi(p,{method:'POST',body:JSON.stringify(b)});
 await post('/auth/login',{handle:'example_seller'});
 const data={game:'dokkaebi',server:1,kind:'sell',title:'체험 제한 테스트',description:'예시',quantity:1000,total_price:800,divisible:true};
 await assert.rejects(()=>post('/listings',data),/활성 매물 1개/);
 const created=await post('/listings',{...data,server:6});
 await assert.rejects(()=>post('/listings',{...data,server:6}),/활성 매물 1개/);
 await post('/auth/login',{handle:'example_buyer'});
 const request=await post('/listings/'+created.id+'/trades',{quantity:1000});
 await assert.rejects(()=>post('/trades/'+request.id+'/action',{action:'accept'}),/작성자/);
 await post('/auth/login',{handle:'example_seller'});await post('/trades/'+request.id+'/action',{action:'accept'});await post('/trades/'+request.id+'/action',{action:'confirm'});
 assert.equal((await demoApi('/users/example_seller')).stats.confirmed,0);
 await post('/auth/login',{handle:'example_buyer'});await post('/trades/'+request.id+'/action',{action:'confirm'});
 assert.equal((await demoApi('/users/example_seller')).stats.confirmed,1);
});
