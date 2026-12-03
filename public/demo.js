// Browser-only, volatile demonstration. Never writes to the server, a Sheet, or a database.
let state;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const stamp=()=>new Date().toISOString();
function initial(){
 const users=[{id:id(101),handle:'example_seller',nickname:'예시 판매자',bio:'서비스 화면을 살펴보기 위한 가상 프로필입니다.',role:'member',created_at:stamp()},{id:id(102),handle:'example_buyer',nickname:'예시 구매자',bio:'실제 이용자나 거래 실적이 아닙니다.',role:'member',created_at:stamp()},{id:id(103),handle:'example_admin',nickname:'예시 운영자',bio:'운영 화면 체험 계정입니다.',role:'admin',created_at:stamp()}];
 const servers=['백운1','해월1','유희1','묘롱1','복분1','아산1'].map((name,i)=>({id:i+1,game_id:'dokkaebi',name}));
 const listings=[
 ['사냥 금전 3만, 분할 거래 가능',1,30000,24000,'sell',0],
 ['금전 5만 구합니다',2,50000,38000,'buy',1],
 ['금전 2만 판매합니다',3,20000,16000,'sell',0],
 ['소량 금전 1만 판매합니다',4,10000,8500,'sell',1],
 ['금전 4만 한 번에 판매합니다',5,40000,30000,'sell',0],
 ['금전 3만 구합니다',6,30000,22500,'buy',1]
 ].map(([title,server,quantity,price,kind,who],i)=>({id:id(i+1),owner_id:users[who].id,game_id:'dokkaebi',game_name:'도깨비의 세계',server_id:server,server_name:servers[server-1].name,kind,title:'[예시] '+title,description:'화면과 거래 흐름을 확인하기 위한 가상 매물입니다. 실제 거래 상대·현재 시세가 아니며 오픈채팅으로 연결되지 않습니다.',quantity,total_price:price,divisible:true,contact_url:'https://open.kakao.com/o/DemoOnly',status:'active',currency:'금전',unit:1000,handle:users[who].handle,nickname:users[who].nickname,created_at:stamp(),updated_at:stamp(),expires_at:new Date(Date.now()+259200000).toISOString()}));
 return {users,servers,listings,current:null,trades:[],favorites:[],reports:[]};
}
const requireUser=()=>{if(!state.current)throw Error('체험 계정을 선택해 주세요.');return state.current;};
const stats=user=>{const a=state.trades.filter(t=>t.status==='completed'&&(t.owner_id===user||t.requester_id===user));return {confirmed:a.length,partners:new Set(a.map(t=>t.owner_id===user?t.requester_id:t.owner_id)).size};};
const available=l=>l.status==='active'&&l.quantity>0&&new Date(l.expires_at)>new Date();
const fail=(ok,message)=>{if(!ok)throw Error(message);};
export async function demoApi(path,options={}){
 state??=initial();const url=new URL(path,'https://demo.invalid'),p=url.pathname,method=options.method||'GET';
 const b=options.body?JSON.parse(options.body):{};let result;
 if(p==='/meta')result={games:[{slug:'dokkaebi',name:'도깨비의 세계',currency:'금전',unit:1000}],servers:state.servers,ready:true,beta:true,preview:true,ads:null,contact:''};
 else if(p==='/me'&&method==='GET')result={user:state.current};
 else if(p==='/auth/login'){state.current=state.users.find(x=>x.handle===b.handle)||state.users[0];result={ok:true};}
 else if(p==='/auth/logout'){state.current=null;result={ok:true};}
 else if(p==='/me'&&method==='PATCH'){const u=requireUser();u.nickname=String(b.nickname||'체험자').slice(0,30);u.bio=String(b.bio||'').slice(0,400);for(const l of state.listings.filter(l=>l.owner_id===u.id))l.nickname=u.nickname;result={ok:true};}
 else if(p==='/listings'&&method==='GET'){
  let ls=state.listings.filter(available);for(const [key,col] of [['game','game_id'],['server','server_id'],['kind','kind']])if(url.searchParams.get(key))ls=ls.filter(l=>String(l[col])===url.searchParams.get(key));
  const q=url.searchParams.get('q');if(q)ls=ls.filter(l=>(l.title+l.description).includes(q));
  ls.sort(url.searchParams.get('sort')==='price'?(a,b)=>a.total_price/a.quantity-b.total_price/b.quantity:(a,b)=>new Date(b.updated_at)-new Date(a.updated_at));const page=Math.max(1,Number(url.searchParams.get('page'))||1);result={listings:ls.slice((page-1)*20,page*20),total:ls.length,page};
 }else if(p==='/listings'&&method==='POST'){
  const u=requireUser();fail(state.listings.length<30,'체험 매물은 최대 30개입니다. 새로고침하면 초기화됩니다.');
  fail(!state.listings.some(l=>l.owner_id===u.id&&l.game_id===b.game&&l.server_id===b.server&&available(l)),'계정당 게임·서버별로 활성 매물 1개만 등록할 수 있습니다. 기존 매물을 수정하거나 종료해 주세요.');
  fail(Number.isInteger(b.quantity)&&b.quantity>0&&b.quantity<=1e9&&Number.isInteger(b.total_price)&&b.total_price>0&&b.total_price<=1e9,'수량과 금액을 확인해 주세요.');
  const server=state.servers.find(x=>x.id===b.server);fail(server&&b.game==='dokkaebi','게임과 서버를 선택해 주세요.');
  fail(typeof b.title==='string'&&b.title.trim().length>=3&&b.title.length<=70,'제목은 3~70자로 입력해 주세요.');
  const l={id:crypto.randomUUID(),owner_id:u.id,handle:u.handle,nickname:u.nickname,game_id:b.game,game_name:'도깨비의 세계',server_id:b.server,server_name:server.name,kind:b.kind,title:'[체험] '+b.title.slice(0,65),description:String(b.description||'').slice(0,1500),quantity:b.quantity,total_price:b.total_price,divisible:b.divisible,contact_url:'https://open.kakao.com/o/DemoOnly',currency:'금전',unit:1000,status:'active',created_at:stamp(),updated_at:stamp(),expires_at:new Date(Date.now()+259200000).toISOString()};state.listings.unshift(l);result={id:l.id};
 }else if(p==='/me/listings'){const u=requireUser();result={listings:state.listings.filter(l=>l.owner_id===u.id)};}
 else if(p==='/me/favorites'){const u=requireUser();result={listings:state.listings.filter(l=>state.favorites.includes(u.id+':'+l.id))};}
 else if(p.startsWith('/users/')){const u=state.users.find(x=>x.handle===p.split('/')[2]);fail(u,'체험 프로필을 찾을 수 없습니다.');result={user:u,stats:stats(u.id),listings:state.listings.filter(l=>l.owner_id===u.id&&available(l))};}
 else if(p==='/trades'){const u=requireUser();result={trades:state.trades.filter(t=>t.owner_id===u.id||t.requester_id===u.id)};}
 else if(p==='/reports'){requireUser();fail(state.reports.length<20,'체험 신고 한도입니다. 새로고침하면 초기화됩니다.');state.reports.push({id:crypto.randomUUID(),reason:b.reason,detail:String(b.detail||'').slice(0,1000),listing_id:b.listing_id,reporter_handle:state.current.handle,status:'open',created_at:stamp()});result={ok:true};}
 else if(p==='/events')result={ok:true};
 else if(p==='/admin/reports'){fail(requireUser().role==='admin','운영자 체험 계정으로 전환해 주세요.');result={reports:state.reports};}
 else if(p==='/admin/metrics'){fail(requireUser().role==='admin','운영자 체험 계정으로 전환해 주세요.');result={events:[]};}
 else if(p.startsWith('/admin/')){fail(requireUser().role==='admin','운영자 체험 계정으로 전환해 주세요.');const r=state.reports.find(x=>x.id===p.split('/')[3]);if(r){r.status='resolved';r.resolution=b.resolution;}result={ok:true};}
 else if(p.startsWith('/favorites/')){const u=requireUser(),key=u.id+':'+p.split('/')[2],has=state.favorites.includes(key);state.favorites=has?state.favorites.filter(x=>x!==key):state.favorites.concat(key);result={saved:!has};}
 else if(p.startsWith('/listings/')){
  const l=state.listings.find(x=>x.id===p.split('/')[2]);fail(l,'이 매물은 이 브라우저의 체험 데이터에만 존재합니다.');const action=p.split('/')[3];
  if(method==='GET')result={listing:l,stats:stats(l.owner_id)};
  else if(action==='trades'){
   const u=requireUser();fail(l.owner_id!==u.id,'구매자 체험 계정으로 전환한 뒤 요청해 주세요.');fail(state.trades.length<30,'체험 거래 한도입니다.');
   fail(available(l),'종료된 매물입니다.');fail(Number.isInteger(b.quantity)&&b.quantity>0&&b.quantity<=l.quantity,'수량을 확인해 주세요.');
   fail(!state.trades.some(t=>t.listing_id===l.id&&t.requester_id===u.id&&['requested','accepted'].includes(t.status)),'이미 진행 중인 요청이 있습니다.');
   const t={id:crypto.randomUUID(),listing_id:l.id,owner_id:l.owner_id,requester_id:u.id,quantity:b.quantity,price:Math.round(l.total_price*b.quantity/l.quantity),title:l.title,kind:l.kind,owner_name:l.nickname,requester_name:u.nickname,status:'requested',owner_confirmed:false,requester_confirmed:false,created_at:stamp()};state.trades.unshift(t);result={id:t.id};
  }else{
   const u=requireUser();fail(l.owner_id===u.id,'본인 체험 매물만 수정할 수 있습니다.');
   if(action==='refresh')l.expires_at=new Date(Date.now()+259200000).toISOString();
   else if(b.status==='closed')l.status='closed';
   else{fail(!state.listings.some(x=>x.id!==l.id&&x.owner_id===u.id&&x.game_id===b.game&&x.server_id===b.server&&available(x)),'이 서버에는 이미 활성 매물 1개가 있습니다.');l.title='[체험] '+String(b.title).slice(0,65);l.description=String(b.description||'').slice(0,1500);l.quantity=b.quantity;l.total_price=b.total_price;l.divisible=b.divisible;l.kind=b.kind;l.server_id=b.server;l.server_name=state.servers.find(s=>s.id===b.server)?.name||l.server_name;}
   l.updated_at=stamp();result={ok:true};
  }
 }else if(p.startsWith('/trades/')){
  const u=requireUser(),t=state.trades.find(x=>x.id===p.split('/')[2]);fail(t&&(t.owner_id===u.id||t.requester_id===u.id),'당사자 체험 계정을 선택해 주세요.');
  if(b.action==='accept'){fail(t.owner_id===u.id&&t.status==='requested','작성자가 대기 요청을 수락할 수 있습니다.');t.status='accepted';}
  if(b.action==='cancel')t.status='cancelled';
  if(b.action==='dispute')t.status='disputed';
  if(b.action==='confirm'){fail(['accepted','completed'].includes(t.status),'먼저 판매자가 요청을 수락해야 합니다.');if(t.status!=='completed'){t[t.owner_id===u.id?'owner_confirmed':'requester_confirmed']=true;if(t.owner_confirmed&&t.requester_confirmed){const l=state.listings.find(x=>x.id===t.listing_id);fail(l.quantity>=t.quantity,'잔여 수량이 부족합니다.');l.quantity-=t.quantity;if(!l.quantity)l.status='closed';t.status='completed';}}}
  result={ok:true};
 }else throw Error('이 기능은 실제 운영 연결 후 제공됩니다.');
 return structuredClone(result);
}
