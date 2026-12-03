import {confirmedTrades,publicTradeHistory} from './trade-history.js';
import {createReadCache} from './read-cache.js';
import {appendCookie,createKakaoAuth} from './kakao-auth.js';
import {randomUUID} from 'node:crypto';
import {HttpError,assert,text,integer,handle,password,hash,token,secretHash,secretVerify,listingInput,proportionalPrice} from './domain.js';
import {SERVERS} from '../public/servers.js';
export {SERVERS};
const GAME={slug:'dokkaebi',name:'도깨비의 세계',currency:'금전',unit:1000};
const publicUser=u=>({id:u.id,handle:u.handle,nickname:u.nickname,bio:u.bio||'',created_at:u.created_at});
const publicListing=l=>{const {applied_trade_ids,...safe}=l;return {...safe,server_name:SERVERS.find(x=>x.id===Number(l.server_id))?.name||String(l.server_id),game_name:GAME.name,currency:GAME.currency,unit:GAME.unit,quantity:Number(l.quantity),total_price:Number(l.total_price),divisible:l.divisible===true||l.divisible==='true'};};
const active=l=>l.status==='active'&&Number(l.quantity)>0&&Date.parse(l.expires_at)>Date.now();
export function createSheetsApi(env,options={}){
 const origin=env.APP_ORIGIN||env.RENDER_EXTERNAL_URL||'http://localhost:'+(env.PORT||3000),secure=origin.startsWith('https:');
 const rate=new Map(),reads=createReadCache();
 async function bridge(action,table,data={}){const value=await rawBridge(action,table,data);if(!['list','get','sessionUser'].includes(action)){const prefixes=action==='tradeAction'?['all:trades','all:listings']:action==='kakaoUser'||table==='users'?['all:users','auth:']:table==='sessions'?['auth:']:['all:'+table];reads.invalidate(prefixes);}return value;}
 async function rawBridge(action,table,data={}){
  if(options.bridge)return options.bridge(action,table,data);
  const endpoint=env.SHEETS_WEBAPP_URL;
  assert(/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint||''),'구글 시트 연결 설정을 확인해 주세요.',503);
  const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:env.SHEETS_BRIDGE_KEY,action,table,...data}),signal:AbortSignal.timeout(20000)});
  assert(r.ok,'구글 시트 응답을 확인해 주세요.',503);let json;try{json=await r.json();}catch{throw new HttpError(503,'Apps Script 배포 권한과 주소를 확인해 주세요.');}
  if(!json.ok)throw new HttpError(json.status||503,json.error||'시트 처리 오류');return json.result;
 }
 const all=t=>reads.read('all:'+t,()=>bridge('list',t),{staleWhileRevalidate:t==='listings'}),get=(t,id)=>t==='listings'?all(t).then(rows=>rows.find(x=>x.id===id)||null):bridge('get',t,{id}),put=(t,data)=>bridge('put',t,{data}),remove=(t,id)=>bridge('remove',t,{id});
 function limit(k,max,ms){const now=Date.now();if(rate.size>10000){for(const [key,v]of rate)if(v.until<now)rate.delete(key);assert(rate.size<10000,'요청이 많습니다.',429);}const r=rate.get(k);if(!r||r.until<now){rate.set(k,{n:1,until:now+ms});return;}assert(++r.n<=max,'요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);}
 async function current(req,{fresh=false}={}){const raw=(req.headers.cookie||'').match(/(?:^|;\s*)sid=([A-Za-z0-9_-]+)/)?.[1];if(!raw)return null;const u=await reads.read('auth:'+hash(raw),()=>bridge('sessionUser','sessions',{id:hash(raw)}),{fresh});return u&&!u.suspended_at&&u.kakao_subject?u:null;}
 async function login(res,u){const raw=token();await put('sessions',{id:hash(raw),user_id:u.id,expires_at:new Date(Date.now()+604800000).toISOString()});appendCookie(res,'sid='+raw+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800'+(secure?'; Secure':''));}
 async function body(req){let size=0,chunks=[];for await(const p of req){size+=p.length;assert(size<=16384,'입력 내용이 너무 깁니다.',413);chunks.push(p);}try{return JSON.parse(Buffer.concat(chunks).toString()||'{}');}catch{throw new HttpError(400,'요청 형식을 확인해 주세요.');}}
 const stats=(trades,id)=>{const list=confirmedTrades(trades).filter(x=>x.owner_id===id||x.requester_id===id);return {confirmed:list.length,partners:new Set(list.map(x=>x.owner_id===id?x.requester_id:x.owner_id)).size};};
 function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
 const kakao=createKakaoAuth({env,origin,bridge,current,login,reply,limit,fetcher:options.kakaoFetch});
 return async(req,res)=>{
  try{
   const url=new URL(req.url,'http://server.local'),p=url.pathname.replace(/^\/api/,''),method=req.method;
   if(p==='/meta'){return reply(res,200,{games:[GAME],servers:SERVERS,ready:true,beta:true,preview:false,storage:'sheets',auth:{kakao:kakao.enabled,kakaoOnly:true},ads:null,contact:env.OPERATOR_CONTACT||''});}
   if(p==='/auth/kakao/callback'&&method==='GET'){await kakao.handle(req,res,url,{},null);return;}
   if(method!=='GET'){assert(req.headers.origin===origin,'다른 사이트에서 보낸 요청은 허용하지 않습니다.',403);assert((req.headers['content-type']||'').startsWith('application/json'),'JSON 요청이 필요합니다.',415);limit('ip:'+hash(req.socket.remoteAddress||''),100,60000);}
   if(['/auth/register','/auth/login','/auth/recover'].includes(p))throw new HttpError(403,'카카오 로그인으로만 가입·로그인할 수 있습니다.');
   const b=method==='GET'?{}:await body(req),needsUser=method!=='GET'||p==='/me'||p.startsWith('/me/')||p==='/trades'||p.startsWith('/admin/'),u=needsUser?await current(req,{fresh:method!=='GET'}):null;
   const auth=()=>{assert(u,'로그인이 필요합니다.',401);return u;},admin=()=>{auth();assert(u.role==='admin','운영자만 사용할 수 있습니다.',403);};
   if(u&&method!=='GET')limit('user:'+u.id,40,60000);
   if(p.startsWith('/auth/')&&method==='POST')limit('auth:'+hash((req.socket.remoteAddress||'')+String(b.handle||'').toLowerCase()),10,600000);
   if(await kakao.handle(req,res,url,b,u))return;
   if(p==='/auth/logout'&&method==='POST'){const raw=(req.headers.cookie||'').match(/(?:^|;\s*)sid=([A-Za-z0-9_-]+)/)?.[1];if(raw)await remove('sessions',hash(raw));res.setHeader('Set-Cookie','sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+(secure?'; Secure':''));return reply(res,200,{ok:true});}
   if(p==='/me'&&method==='GET')return reply(res,200,{user:u?{...publicUser(u),role:u.role,kakao_linked:!!u.kakao_subject}:null});
   if(p==='/me'&&method==='PATCH'){auth();await put('users',{...u,nickname:text(b.nickname,30,1),bio:text(b.bio||'',400)});return reply(res,200,{ok:true});}
   if(p==='/listings'&&method==='GET'){
    let list=(await all('listings')).filter(active);for(const [k,c]of[['game','game_id'],['server','server_id'],['kind','kind']])if(url.searchParams.get(k))list=list.filter(x=>String(x[c])===url.searchParams.get(k));
    const q=(url.searchParams.get('q')||'').slice(0,80).toLowerCase();if(q)list=list.filter(x=>(x.title+' '+x.description).toLowerCase().includes(q));
    list.sort(url.searchParams.get('sort')==='price'?(a,b)=>a.total_price/a.quantity-b.total_price/b.quantity:(a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
    const page=Math.max(1,Math.min(100,Math.floor(Number(url.searchParams.get('page')))||1));return reply(res,200,{listings:list.slice((page-1)*20,page*20).map(publicListing),total:list.length,page});
   }
   if(p==='/me/listings'){auth();return reply(res,200,{listings:(await all('listings')).filter(x=>x.owner_id===u.id).map(publicListing)});}
   if(p==='/me/favorites'){auth();const [favorites,listings]=await Promise.all([all('favorites'),all('listings')]);const ids=favorites.filter(x=>x.user_id===u.id).map(x=>x.listing_id);return reply(res,200,{listings:listings.filter(x=>ids.includes(x.id)&&x.status!=='hidden').map(publicListing)});}
   const profile=p.match(/^\/users\/([a-z0-9_-]+)$/);
   if(profile){
    const [users,trades,listings]=await Promise.all([all('users'),all('trades'),all('listings')]);
    const user=users.find(x=>x.handle===profile[1]&&!x.suspended_at);assert(user,'프로필을 찾을 수 없습니다.',404);
    const activity=publicTradeHistory({trades,users,listings,userId:user.id,page:url.searchParams.get('history_page')});
    return reply(res,200,{user:publicUser(user),...activity,listings:listings.filter(x=>x.owner_id===user.id&&active(x)).map(publicListing)});
   }
   if(p==='/listings'&&method==='POST'){
    auth();const x=listingInput(b);assert(x.game==='dokkaebi'&&SERVERS.some(s=>s.id===x.server),'게임과 서버를 확인해 주세요.');
    const now=new Date().toISOString(),l={...x,id:randomUUID(),owner_id:u.id,game_id:x.game,server_id:x.server,handle:u.handle,nickname:u.nickname,status:'active',created_at:now,updated_at:now,expires_at:new Date(Date.now()+259200000).toISOString(),applied_trade_ids:'[]'};
    delete l.game;delete l.server;await bridge('listingSave','listings',{data:l});return reply(res,201,{id:l.id});
   }
   const listing=p.match(/^\/listings\/([a-f0-9-]{36})(?:\/(refresh|trades))?$/);
   if(listing){
    const [l,tradeRows]=await Promise.all([get('listings',listing[1]),method==='GET'?all('trades'):Promise.resolve(null)]);assert(l&&l.status!=='hidden','매물을 찾을 수 없습니다.',404);
    if(method==='GET')return reply(res,200,{listing:publicListing(l),stats:stats(tradeRows,l.owner_id)});
    auth();
    if(listing[2]==='trades'&&method==='POST'){
     assert(active(l),'현재 거래할 수 없는 매물입니다.',409);assert(l.owner_id!==u.id,'본인 매물에는 요청할 수 없습니다.');
     const quantity=integer(b.quantity);assert(quantity<=Number(l.quantity)&&(l.divisible||quantity===Number(l.quantity)),'수량과 분할 여부를 확인해 주세요.');
     const t={id:randomUUID(),listing_id:l.id,owner_id:l.owner_id,requester_id:u.id,quantity,price:proportionalPrice(l.total_price,l.quantity,quantity),title:l.title,kind:l.kind,game_id:l.game_id,server_id:Number(l.server_id),owner_name:l.nickname,requester_name:u.nickname,status:'requested',owner_confirmed:false,requester_confirmed:false,created_at:new Date().toISOString()};
     await put('trades',t);return reply(res,201,{id:t.id});
    }
    assert(l.owner_id===u.id,'본인 매물만 변경할 수 있습니다.',403);
    let changed={...l,expected_updated_at:l.updated_at,updated_at:new Date().toISOString()};
    if(listing[2]==='refresh'){assert(Date.now()-Date.parse(l.updated_at)>=600000,'매물은 10분 간격으로 갱신할 수 있습니다.',429);assert(Number(l.quantity)>0,'수량을 먼저 확인해 주세요.');changed.status='active';changed.expires_at=new Date(Date.now()+259200000).toISOString();}
    else if(method==='PATCH'&&b.status==='closed')changed.status='closed';
    else if(method==='PATCH'){const x=listingInput(b);assert(x.game==='dokkaebi'&&SERVERS.some(s=>s.id===x.server),'게임과 서버를 확인해 주세요.');changed={...changed,...x,game_id:x.game,server_id:x.server};delete changed.game;delete changed.server;}
    else throw new HttpError(405,'허용되지 않은 요청입니다.');
    await bridge('listingSave','listings',{data:changed});return reply(res,200,{ok:true});
   }
   if(p==='/trades'&&method==='GET'){auth();const [trades,users]=await Promise.all([all('trades'),all('users')]);return reply(res,200,{trades:trades.filter(x=>x.owner_id===u.id||x.requester_id===u.id).map(t=>{const partner=users.find(x=>x.id===(t.owner_id===u.id?t.requester_id:t.owner_id)&&!x.suspended_at);return {...t,counterparty:partner?{handle:partner.handle,nickname:partner.nickname}:null};})});}
   const trade=p.match(/^\/trades\/([a-f0-9-]{36})\/action$/);
   if(trade&&method==='POST'){auth();await bridge('tradeAction','trades',{id:trade[1],user_id:u.id,data:{action:text(b.action,20,1)}});return reply(res,200,{ok:true});}
   const favorite=p.match(/^\/favorites\/([a-f0-9-]{36})$/);
   if(favorite&&method==='POST'){auth();assert(await get('listings',favorite[1]),'매물을 찾을 수 없습니다.',404);const id=hash(u.id+':'+favorite[1]),old=await get('favorites',id);if(old)await remove('favorites',id);else await put('favorites',{id,user_id:u.id,listing_id:favorite[1]});return reply(res,200,{saved:!old});}
   if(p==='/reports'&&method==='POST'){auth();limit('report:'+u.id,10,3600000);assert(await get('listings',text(b.listing_id,36,36)),'매물을 찾을 수 없습니다.',404);await put('reports',{id:randomUUID(),reporter_id:u.id,reporter_handle:u.handle,listing_id:b.listing_id,reason:text(b.reason,40,1),detail:text(b.detail,1000,5),status:'open',created_at:new Date().toISOString()});return reply(res,201,{ok:true});}
   if(p==='/admin/reports'){admin();const reports=await all('reports'),listings=await all('listings');return reply(res,200,{reports:reports.map(r=>({...r,target_user_id:listings.find(l=>l.id===r.listing_id)?.owner_id,target_handle:listings.find(l=>l.id===r.listing_id)?.handle}))});}
   if(p==='/admin/metrics'){admin();return reply(res,200,{events:[{event_type:'등록 매물',count:(await all('listings')).length},{event_type:'거래 요청',count:(await all('trades')).length}]});}
   const report=p.match(/^\/admin\/reports\/([a-f0-9-]{36})\/resolve$/);
   if(report&&method==='POST'){admin();const r=await get('reports',report[1]);assert(r&&r.status==='open','검토 대기 중인 신고가 아닙니다.',409);assert(['resolve','hide','dismiss'].includes(b.action),'처리 동작을 확인해 주세요.');if(b.action==='hide'){const l=await get('listings',r.listing_id);await put('listings',{...l,expected_updated_at:l.updated_at,status:'hidden'});}await put('reports',{...r,status:b.action==='dismiss'?'dismissed':'resolved',resolution:text(b.resolution,1000,5),resolved_by:u.id,resolved_at:new Date().toISOString()});return reply(res,200,{ok:true});}
   const suspend=p.match(/^\/admin\/users\/([a-f0-9-]{36})\/suspend$/);
   if(suspend&&method==='POST'){admin();const target=await get('users',suspend[1]);assert(target&&target.role!=='admin','일반 계정만 제한할 수 있습니다.');await put('users',{...target,suspended_at:new Date().toISOString(),suspension_reason:text(b.reason,400,5)});return reply(res,200,{ok:true});}
   if(p==='/events'&&method==='POST')return reply(res,200,{ok:true,recorded:false});
   throw new HttpError(404,'요청한 기능을 찾을 수 없습니다.');
  }catch(err){reply(res,err.status||503,{error:err.status?err.message:'구글 시트 연결을 확인해 주세요.'});}
 };
}
