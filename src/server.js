import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { database, migrate, transaction } from './db.js';
import { HttpError, assert, text, integer, contact, handle, password, hash, token, secretHash, secretVerify, listingInput, escapeHtml, proportionalPrice } from './domain.js';

const assets={ '/servers.js':['servers.js','text/javascript; charset=utf-8'], '/demo.js':['demo.js','text/javascript; charset=utf-8'], '/preview-config.js':['preview-config.js','text/javascript; charset=utf-8'], '/app.js':['app.js','text/javascript; charset=utf-8'], '/styles.css':['styles.css','text/css; charset=utf-8'], '/icon.svg':['icon.svg','image/svg+xml'] };
const userFields='id,handle,nickname,bio,role,created_at';
const projection="l.id,l.owner_id,l.game_id,l.server_id,l.kind,l.title,l.description,l.quantity::int,l.total_price::int,l.divisible,l.contact_url,l.status,l.created_at,l.updated_at,l.expires_at,u.handle,u.nickname,s.name AS server_name,g.name AS game_name,g.currency,g.unit";
const joins='FROM listings l JOIN users u ON u.id=l.owner_id JOIN servers s ON s.id=l.server_id JOIN games g ON g.slug=l.game_id';
const publicCondition="l.status<>'hidden' AND u.suspended_at IS NULL";
const uid=/^[a-f0-9-]{36}$/i;

export async function createApp(env=process.env){
 const pool=database(env.DATABASE_URL);
 if(pool)await migrate(pool);
 const template=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 const cssAssets=new Map(await Promise.all(Object.entries(assets).map(async([url,[name,type]])=>[url,{body:await readFile(new URL('../public/'+name,import.meta.url)),type}])));
 const origin=env.APP_ORIGIN||env.RENDER_EXTERNAL_URL||'http://localhost:'+(env.PORT||3000);
 const secure=new URL(origin).protocol==='https:';
 const disabledLimits=env.NODE_ENV==='test';
 const stat=async(client,id)=>{const r=await client.query("SELECT count(*)::int AS confirmed,count(DISTINCT CASE WHEN owner_id=$1 THEN requester_id ELSE owner_id END)::int AS partners FROM trades WHERE (owner_id=$1 OR requester_id=$1) AND status='completed'",[id]);return r.rows[0];};
 async function audit(c,user,action,target,detail=''){await c.query('INSERT INTO audit_logs(id,actor_id,action,target_id,detail) VALUES($1,$2,$3,$4,$5)',[randomUUID(),user,action,target,detail]);}
 async function limit(key,max,seconds){
  if(disabledLimits)return;
  const r=await pool.query("INSERT INTO rate_limits(key,count,expires_at) VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.expires_at<now() THEN 1 ELSE rate_limits.count+1 END,expires_at=CASE WHEN rate_limits.expires_at<now() THEN now()+$2*interval '1 second' ELSE rate_limits.expires_at END RETURNING count",[key,seconds]);
  assert(r.rows[0].count<=max,'요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);
 }
 async function current(req){const match=(req.headers.cookie||'').match(/(?:^|;\s*)sid=([A-Za-z0-9_-]+)/);if(!match)return null;const r=await pool.query("SELECT u."+userFields.split(',').join(',u.')+" FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.suspended_at IS NULL",[hash(match[1])]);return r.rows[0]||null;}
 async function session(res,userId){const raw=token();await pool.query("DELETE FROM sessions WHERE expires_at<now()");await pool.query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hash(raw),userId]);res.setHeader('Set-Cookie','sid='+raw+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800'+(secure?'; Secure':''));}
 function json(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
 async function body(req){let n=0,parts=[];for await(const part of req){n+=part.length;assert(n<=16384,'입력 내용이 너무 깁니다.',413);parts.push(part);}try{return JSON.parse(Buffer.concat(parts).toString()||'{}');}catch{throw new HttpError(400,'요청 형식이 올바르지 않습니다.');}}
 async function getListing(id,client=pool){assert(uid.test(id),'매물을 찾을 수 없습니다.',404);const r=await client.query("SELECT "+projection+" "+joins+" WHERE l.id=$1 AND "+publicCondition,[id]);assert(r.rows[0],'매물을 찾을 수 없습니다.',404);return r.rows[0];}
 const app=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://www.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com; connect-src 'self' https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com; frame-src https://*.googlesyndication.com https://*.doubleclick.net https://www.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'");
  if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  try{
   const url=new URL(req.url,'http://localhost'),p=url.pathname,method=req.method;
   if(method==='GET'&&p==='/healthz')return json(res,200,{ok:true,version:'0.1.0'});
   if(method==='GET'&&p==='/readyz'){assert(pool,'DB 연결이 필요합니다.',503);await pool.query('SELECT 1');return json(res,200,{ok:true});}
   if(method==='GET'&&cssAssets.has(p)){const a=cssAssets.get(p);res.writeHead(200,{'Content-Type':a.type,'Cache-Control':'public,max-age=300'});return res.end(a.body);}
   if(method==='GET'&&p==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('User-agent: *\nDisallow: /api/\nDisallow: /me\nDisallow: /trades\nDisallow: /admin\n');}
   if(p.startsWith('/api/')){
    if(p==='/api/meta'&&method==='GET'){
     const games=pool?(await pool.query('SELECT slug,name,currency,unit FROM games WHERE active ORDER BY name')).rows:[];
     const servers=pool?(await pool.query('SELECT id,game_id,name FROM servers WHERE active ORDER BY name')).rows:[];
     const adClient=/^ca-pub-\d{16}$/.test(env.ADSENSE_CLIENT||'')?env.ADSENSE_CLIENT:'';
     const adSlot=/^\d+$/.test(env.ADSENSE_SLOT||'')?env.ADSENSE_SLOT:'';
     return json(res,200,{games,servers,ready:!!pool,beta:env.PUBLIC_BETA!=='false',testBeta:env.TEST_BETA==='true',contact:env.OPERATOR_CONTACT||'',ads:env.ADS_ENABLED==='true'&&adClient&&adSlot?{client:adClient,slot:adSlot}:null});
    }
    assert(pool,'저장소 연결을 준비하고 있습니다. 등록 기능은 아직 열리지 않았습니다.',503);
    const u=await current(req);
    const b=method==='GET'?{}:await body(req);
    if(method!=='GET'){
     assert(req.headers.origin===origin,'다른 사이트에서 보낸 요청은 처리하지 않습니다.',403);
     assert((req.headers['content-type']||'').startsWith('application/json'),'JSON 요청이 필요합니다.',415);
     const rawIP=env.TRUST_PROXY==='1'?String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim():req.socket.remoteAddress;
     await limit('ip:'+hash(rawIP||'unknown'),200,60);
     if(p.startsWith('/api/auth/'))await limit('auth:'+hash(rawIP||'unknown'),20,600);
     if(u)await limit('user:'+u.id,100,60);
    }
    const auth=()=>{assert(u,'로그인이 필요합니다.',401);return u;};
    const admin=()=>{auth();assert(u.role==='admin','운영자만 사용할 수 있습니다.',403);};
    if(method==='POST'&&p==='/api/auth/register'){
     const h=handle(b.handle),nick=text(b.nickname,30,1),pw=password(b.password),recovery=token(),id=randomUUID();
     assert(b.agree===true,'이용약관과 개인정보 안내에 동의해 주세요.');
     await pool.query('INSERT INTO users(id,handle,nickname,password_hash,recovery_hash) VALUES($1,$2,$3,$4,$5)',[id,h,nick,await secretHash(pw),await secretHash(recovery)]);
     await session(res,id);return json(res,201,{user:{id,handle:h,nickname:nick,role:'member'},recovery});
    }
    if(method==='POST'&&p==='/api/auth/login'){
     const h=text(b.handle,24,3).toLowerCase();assert(typeof b.password==='string'&&b.password.length>=1&&b.password.length<=128,'비밀번호를 확인해 주세요.');const pw=b.password;
     const row=(await pool.query('SELECT * FROM users WHERE handle=$1',[h])).rows[0];
     const dummy='0'.repeat(32)+':'+ '0'.repeat(128);
     const ok=await secretVerify(pw,row?.password_hash||dummy);
     assert(ok&&row&&!row.suspended_at,'아이디 또는 비밀번호를 확인해 주세요.',401);
     await session(res,row.id);return json(res,200,{ok:true});
    }
    if(method==='POST'&&p==='/api/auth/recover'){
     const h=text(b.handle,24,3).toLowerCase(),code=text(b.recovery,100,1),pw=password(b.password);
     const recovery=token();
     await transaction(pool,async c=>{
      const row=(await c.query('SELECT * FROM users WHERE handle=$1 FOR UPDATE',[h])).rows[0];
      assert(row&&!row.suspended_at&&await secretVerify(code,row.recovery_hash),'아이디 또는 복구 코드를 확인해 주세요.',401);
      await c.query('UPDATE users SET password_hash=$1,recovery_hash=$2 WHERE id=$3',[await secretHash(pw),await secretHash(recovery),row.id]);
      await c.query('DELETE FROM sessions WHERE user_id=$1',[row.id]);await audit(c,row.id,'account.recover',row.id);
     });return json(res,200,{ok:true,recovery});
    }
    if(method==='POST'&&p==='/api/auth/logout'){
     const match=(req.headers.cookie||'').match(/(?:^|;\s*)sid=([A-Za-z0-9_-]+)/);if(match)await pool.query('DELETE FROM sessions WHERE token_hash=$1',[hash(match[1])]);
     res.setHeader('Set-Cookie','sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+(secure?'; Secure':''));return json(res,200,{ok:true});
    }
    if(method==='GET'&&p==='/api/me')return json(res,200,{user:u});
    if(method==='PATCH'&&p==='/api/me'){auth();await pool.query('UPDATE users SET nickname=$1,bio=$2 WHERE id=$3',[text(b.nickname,30,1),text(b.bio??'',400),u.id]);return json(res,200,{ok:true});}
    if(method==='GET'&&p==='/api/listings'){
     const params=[],where=[publicCondition,"l.status='active'","l.expires_at>now()","l.quantity>0"];
     for(const [key,col] of [['game','l.game_id'],['server','l.server_id'],['kind','l.kind']]){if(url.searchParams.get(key)){params.push(url.searchParams.get(key));where.push(col+'=$'+params.length);}}
     if(url.searchParams.get('q')){params.push('%'+url.searchParams.get('q').slice(0,80)+'%');where.push("(l.title ILIKE $"+params.length+" OR l.description ILIKE $"+params.length+")");}
     const page=Math.max(1,Math.min(1000,Math.floor(Number(url.searchParams.get('page')))||1));
     const sort=url.searchParams.get('sort')==='price'?'l.total_price::numeric / NULLIF(l.quantity,0) ASC,l.updated_at DESC':'l.updated_at DESC';
     const total=(await pool.query('SELECT count(*)::int AS n '+joins+' WHERE '+where.join(' AND '),params)).rows[0].n;
     params.push((page-1)*20);
     const rows=(await pool.query('SELECT '+projection+' '+joins+' WHERE '+where.join(' AND ')+' ORDER BY '+sort+' LIMIT 20 OFFSET $'+params.length,params)).rows;
     return json(res,200,{listings:rows,total,page});
    }
    if(method==='GET'&&p==='/api/me/listings'){auth();const rows=(await pool.query('SELECT '+projection+' '+joins+' WHERE l.owner_id=$1 ORDER BY l.created_at DESC LIMIT 100',[u.id])).rows;return json(res,200,{listings:rows});}
    const profile=p.match(/^\/api\/users\/([a-z0-9_-]+)$/);
    if(method==='GET'&&profile){const row=(await pool.query('SELECT id,handle,nickname,bio,created_at FROM users WHERE handle=$1 AND suspended_at IS NULL',[profile[1]])).rows[0];assert(row,'프로필을 찾을 수 없습니다.',404);return json(res,200,{user:row,stats:await stat(pool,row.id),listings:(await pool.query('SELECT '+projection+' '+joins+" WHERE "+publicCondition+" AND l.owner_id=$1 AND l.status='active' AND l.expires_at>now() ORDER BY l.updated_at DESC LIMIT 30",[row.id])).rows});}
    if(method==='POST'&&p==='/api/listings'){
     auth();const x=listingInput(b);const server=(await pool.query('SELECT id FROM servers WHERE id=$1 AND game_id=$2 AND active',[x.server,x.game])).rows[0];assert(server,'게임과 서버를 확인해 주세요.');
     await limit('listing:'+u.id,10,86400);
     const id=randomUUID();await transaction(pool,async c=>{await c.query("UPDATE listings SET status='closed' WHERE owner_id=$1 AND status='active' AND expires_at<=now()",[u.id]);await c.query('INSERT INTO listings(id,owner_id,game_id,server_id,kind,title,description,quantity,total_price,divisible,contact_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,u.id,x.game,x.server,x.kind,x.title,x.description,x.quantity,x.total_price,x.divisible,x.contact_url]);});return json(res,201,{id});
    }
    const listing=p.match(/^\/api\/listings\/([a-f0-9-]{36})(?:\/(refresh|trades))?$/);
    if(listing){
     const id=listing[1],action=listing[2];
     if(method==='GET'&&!action){const row=await getListing(id);return json(res,200,{listing:row,stats:await stat(pool,row.owner_id)});}
     auth();
     if(method==='PATCH'&&!action){
      await transaction(pool,async c=>{
       const row=(await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE',[id])).rows[0];assert(row&&row.owner_id===u.id,'본인 매물만 변경할 수 있습니다.',403);assert(row.status!=='hidden','운영자가 숨긴 매물은 변경할 수 없습니다.',403);
       if(b.status==='closed'){await c.query("UPDATE listings SET status='closed',updated_at=now() WHERE id=$1",[id]);}
       else {
        const x=listingInput(b);assert((await c.query('SELECT id FROM servers WHERE id=$1 AND game_id=$2 AND active',[x.server,x.game])).rows[0],'게임과 서버를 확인해 주세요.');
        const pending=(await c.query("SELECT 1 FROM trades WHERE listing_id=$1 AND status IN('requested','accepted') LIMIT 1",[id])).rowCount;
        assert(!pending,'진행 중인 거래를 마친 뒤 매물을 수정해 주세요.',409);
        await c.query("UPDATE listings SET game_id=$1,server_id=$2,kind=$3,title=$4,description=$5,quantity=$6,total_price=$7,divisible=$8,contact_url=$9,updated_at=now() WHERE id=$10",[x.game,x.server,x.kind,x.title,x.description,x.quantity,x.total_price,x.divisible,x.contact_url,id]);
       }await audit(c,u.id,'listing.update',id);
      });return json(res,200,{ok:true});
     }
     if(method==='POST'&&action==='refresh'){
      const r=await pool.query("UPDATE listings SET status='active',updated_at=now(),expires_at=now()+interval '72 hours' WHERE id=$1 AND owner_id=$2 AND status<>'hidden' AND quantity>0 AND updated_at<now()-interval '10 minutes' RETURNING id",[id,u.id]);
      assert(r.rowCount,'본인 매물을 10분 간격으로 갱신할 수 있습니다.',409);return json(res,200,{ok:true});
     }
     if(method==='POST'&&action==='trades'){
      const quantity=integer(b.quantity);const tradeId=randomUUID();
      await transaction(pool,async c=>{
       const row=(await c.query('SELECT l.*,u.suspended_at FROM listings l JOIN users u ON u.id=l.owner_id WHERE l.id=$1 FOR UPDATE OF l',[id])).rows[0];
       assert(row&&row.status==='active'&&new Date(row.expires_at)>new Date()&&!row.suspended_at,'현재 거래할 수 없는 매물입니다.',409);
       assert(row.owner_id!==u.id,'본인 매물에는 거래를 요청할 수 없습니다.');
       assert(quantity<=Number(row.quantity)&&(row.divisible||quantity===Number(row.quantity)),'거래 수량과 분할 가능 여부를 확인해 주세요.');
       await c.query('INSERT INTO trades(id,listing_id,requester_id,owner_id,quantity,price) VALUES($1,$2,$3,$4,$5,$6)',[tradeId,id,u.id,row.owner_id,quantity,proportionalPrice(row.total_price,row.quantity,quantity)]);
      });return json(res,201,{id:tradeId});
     }
    }
    if(method==='GET'&&p==='/api/trades'){auth();const rows=(await pool.query("SELECT t.id,t.listing_id,t.requester_id,t.owner_id,t.quantity::int,t.price::int,t.status,t.owner_confirmed,t.requester_confirmed,t.created_at,l.title,l.kind,l.contact_url,o.nickname AS owner_name,r.nickname AS requester_name FROM trades t JOIN listings l ON l.id=t.listing_id JOIN users o ON o.id=t.owner_id JOIN users r ON r.id=t.requester_id WHERE t.owner_id=$1 OR t.requester_id=$1 ORDER BY t.created_at DESC LIMIT 100",[u.id])).rows;return json(res,200,{trades:rows});}
    const trade=p.match(/^\/api\/trades\/([a-f0-9-]{36})\/action$/);
    if(method==='POST'&&trade){
     auth();const action=text(b.action,20,1);assert(['accept','confirm','cancel','dispute'].includes(action),'처리할 동작을 확인해 주세요.');
     await transaction(pool,async c=>{
      const t=(await c.query('SELECT * FROM trades WHERE id=$1 FOR UPDATE',[trade[1]])).rows[0];assert(t&&(t.owner_id===u.id||t.requester_id===u.id),'거래 당사자만 처리할 수 있습니다.',403);
      const own=t.owner_id===u.id;
      if(action==='accept'){assert(own&&t.status==='requested','작성자가 대기 중인 요청을 수락할 수 있습니다.',409);const l=(await c.query('SELECT l.status,l.quantity,u.suspended_at FROM listings l JOIN users u ON u.id=l.owner_id WHERE l.id=$1',[t.listing_id])).rows[0];assert(l&&l.status==='active'&&!l.suspended_at&&Number(l.quantity)>=Number(t.quantity),'현재 수락할 수 없는 매물입니다.',409);await c.query("UPDATE trades SET status='accepted',updated_at=now() WHERE id=$1",[t.id]);}
      if(action==='cancel'){assert(['requested','accepted','cancelled'].includes(t.status),'진행 중인 거래만 취소할 수 있습니다.',409);await c.query("UPDATE trades SET status='cancelled',updated_at=now() WHERE id=$1",[t.id]);}
      if(action==='dispute'){assert(['accepted','completed','disputed'].includes(t.status),'진행 중이거나 완료한 거래만 문제를 제기할 수 있습니다.',409);await c.query("UPDATE trades SET status='disputed',updated_at=now() WHERE id=$1",[t.id]);await c.query("INSERT INTO reports(id,reporter_id,trade_id,reason,detail) VALUES($1,$2,$3,'거래 문제','당사자가 거래 확인 화면에서 문제를 제기했습니다.')",[randomUUID(),u.id,t.id]);}
      if(action==='confirm'){
       if(t.status==='completed')return;
       assert(t.status==='accepted','수락된 거래만 완료 확인할 수 있습니다.',409);
       const col=own?'owner_confirmed':'requester_confirmed';
       await c.query('UPDATE trades SET '+col+'=true,updated_at=now() WHERE id=$1',[t.id]);
       if((own||t.owner_confirmed)&&(!own||t.requester_confirmed)){
        const l=(await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE',[t.listing_id])).rows[0];
        assert(l.status!=='hidden'&&Number(l.quantity)>=Number(t.quantity),'매물 잔여 수량을 확인해야 합니다. 운영자에게 문의해 주세요.',409);
        const remaining=Number(l.quantity)-Number(t.quantity);
        await c.query("UPDATE listings SET quantity=$1::bigint,total_price=$2::bigint,status=CASE WHEN $1::bigint=0 THEN 'closed' ELSE status END,updated_at=now() WHERE id=$3",[remaining,remaining?proportionalPrice(l.total_price,l.quantity,remaining):0,l.id]);
        await c.query("UPDATE trades SET status='completed' WHERE id=$1",[t.id]);
       }
      }await audit(c,u.id,'trade.'+action,t.id);
     });return json(res,200,{ok:true});
    }
    if(method==='GET'&&p==='/api/me/favorites'){auth();return json(res,200,{listings:(await pool.query('SELECT '+projection+' '+joins+' JOIN favorites f ON f.listing_id=l.id WHERE f.user_id=$1 AND '+publicCondition+' ORDER BY l.updated_at DESC LIMIT 100',[u.id])).rows});}
    const favorite=p.match(/^\/api\/favorites\/([a-f0-9-]{36})$/);
    if(method==='POST'&&favorite){auth();await getListing(favorite[1]);const r=await pool.query('DELETE FROM favorites WHERE user_id=$1 AND listing_id=$2 RETURNING listing_id',[u.id,favorite[1]]);if(!r.rowCount)await pool.query('INSERT INTO favorites(user_id,listing_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[u.id,favorite[1]]);return json(res,200,{saved:!r.rowCount});}
    if(method==='POST'&&p==='/api/reports'){
     auth();await limit('report:'+u.id,10,3600);assert(uid.test(b.listing_id||'')!==uid.test(b.trade_id||''),'신고 대상을 하나 선택해 주세요.');
     if(b.listing_id)await getListing(b.listing_id);
     if(b.trade_id)assert((await pool.query('SELECT id FROM trades WHERE id=$1 AND (owner_id=$2 OR requester_id=$2)',[b.trade_id,u.id])).rowCount,'신고할 거래를 찾을 수 없습니다.',404);
     await pool.query('INSERT INTO reports(id,reporter_id,listing_id,trade_id,reason,detail) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),u.id,b.listing_id||null,b.trade_id||null,text(b.reason,40,1),text(b.detail??'',1000,5)]);return json(res,201,{ok:true});
    }
    if(method==='GET'&&p==='/api/admin/reports'){admin();return json(res,200,{reports:(await pool.query('SELECT r.*,u.handle AS reporter_handle,COALESCE(l.owner_id,CASE WHEN t.owner_id=r.reporter_id THEN t.requester_id ELSE t.owner_id END) AS target_user_id,target.handle AS target_handle FROM reports r JOIN users u ON u.id=r.reporter_id LEFT JOIN listings l ON l.id=r.listing_id LEFT JOIN trades t ON t.id=r.trade_id LEFT JOIN users target ON target.id=COALESCE(l.owner_id,CASE WHEN t.owner_id=r.reporter_id THEN t.requester_id ELSE t.owner_id END) ORDER BY r.created_at DESC LIMIT 100')).rows});}
    const report=p.match(/^\/api\/admin\/reports\/([a-f0-9-]{36})\/resolve$/);
    if(method==='POST'&&report){
     admin();assert(['resolve','hide','dismiss'].includes(b.action),'처리 동작을 확인해 주세요.');const resolution=text(b.resolution,1000,5);
     await transaction(pool,async c=>{const r=(await c.query("SELECT * FROM reports WHERE id=$1 AND status='open' FOR UPDATE",[report[1]])).rows[0];assert(r,'처리 대기 중인 신고가 아닙니다.',409);
      if(b.action==='hide'){assert(r.listing_id,'매물 신고에서만 숨길 수 있습니다.');await c.query("UPDATE listings SET status='hidden' WHERE id=$1",[r.listing_id]);}
      await c.query('UPDATE reports SET status=$1,resolution=$2,resolved_by=$3,resolved_at=now() WHERE id=$4',[b.action==='dismiss'?'dismissed':'resolved',resolution,u.id,r.id]);await audit(c,u.id,'report.'+b.action,r.id,resolution);
     });return json(res,200,{ok:true});
    }
    const suspension=p.match(/^\/api\/admin\/users\/([a-f0-9-]{36})\/suspend$/);
    if(method==='POST'&&suspension){admin();assert(suspension[1]!==u.id,'자신의 운영 권한은 제한할 수 없습니다.');const reason=text(b.reason,400,5);await transaction(pool,async c=>{const target=(await c.query('SELECT role FROM users WHERE id=$1 FOR UPDATE',[suspension[1]])).rows[0];assert(target&&target.role!=='admin','일반 사용자만 제한할 수 있습니다.');await c.query('UPDATE users SET suspended_at=now() WHERE id=$1',[suspension[1]]);await c.query('DELETE FROM sessions WHERE user_id=$1',[suspension[1]]);await audit(c,u.id,'user.suspend',suspension[1],reason);});return json(res,200,{ok:true});}
    if(method==='GET'&&p==='/api/admin/metrics'){admin();return json(res,200,{events:(await pool.query("SELECT event_type,sum(count)::int AS count FROM events WHERE day>=current_date-30 GROUP BY event_type")).rows});}
    if(method==='POST'&&p==='/api/events'){
     assert(['listing_view','contact_click','share'].includes(b.type),'허용되지 않은 이벤트입니다.');await getListing(text(b.listing_id,36,36));
     await limit('event:'+hash((req.socket.remoteAddress||'')+b.listing_id+b.type),10,3600);
     await pool.query("INSERT INTO events(event_type,listing_id,count) VALUES($1,$2,1) ON CONFLICT(event_type,listing_id,day) DO UPDATE SET count=events.count+1",[b.type,b.listing_id]);return json(res,200,{ok:true});
    }
    throw new HttpError(404,'요청한 기능을 찾을 수 없습니다.');
   }
   if(method!=='GET')throw new HttpError(405,'허용되지 않은 요청입니다.');
   const isKnown=/^\/(?:listings\/[a-f0-9-]{36}|u\/[a-z0-9_-]+|new|me|trades|admin|guide|terms|privacy)?$/.test(p);
   assert(isKnown,'페이지를 찾을 수 없습니다.',404);
   let title='모아장터 · 게임 거래를 한곳에',description='서버별 매물 찾기부터 개인 거래 페이지, 양측 완료 확인까지. 무료 게임 거래 게시판.';
   const detail=p.match(/^\/listings\/([a-f0-9-]{36})$/);
   if(detail&&pool){const l=await getListing(detail[1]);title=l.title+' · 모아장터';description=l.server_name+' · '+Number(l.quantity).toLocaleString('ko-KR')+' '+l.currency+' · 총 '+Number(l.total_price).toLocaleString('ko-KR')+'원';}
   if(['/me','/trades','/admin','/new'].includes(p))res.setHeader('X-Robots-Tag','noindex, nofollow');
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
   res.end(template.replaceAll('{{TITLE}}',escapeHtml(title)).replaceAll('{{DESCRIPTION}}',escapeHtml(description)).replaceAll('{{URL}}',escapeHtml(origin+p)));
  }catch(e){
   const status=e.status||(e.code==='23505'?409:e.code==='22P02'||e.code==='23503'?400:500);
   const message=e.constraint==='listings_one_active_per_server'?'계정당 게임·서버별 활성 매물은 1개만 등록할 수 있습니다. 기존 매물을 수정하거나 종료해 주세요.':e.status?e.message:e.code==='23505'?'이미 등록된 아이디이거나 진행 중인 요청입니다.':status===400?'입력한 정보를 확인해 주세요.':'처리 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.';
   if(status>=500)console.error('request_error',e.code||e.name);
   if(!res.headersSent)json(res,status,{error:message});else res.end();
  }
 });
 return {app,pool,close:async()=>{await new Promise(resolve=>app.close(resolve));if(pool)await pool.end();}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const instance=await createApp();instance.app.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Game Trade Hub ready'));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{await instance.close();process.exit(0);});
}
