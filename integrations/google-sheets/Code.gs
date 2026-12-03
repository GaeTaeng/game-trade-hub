/**
 * Private Google Sheets bridge. Bind this project to the prepared spreadsheet.
 * Execute setup() once, then deploy as a web app (execute as owner).
 * BRIDGE_KEY is private. Never expose it to browser code or share this sheet publicly.
 */
const STORE_ID='1p1ZVh4yX2UuoomuzUDkqOfireof1RIlPLyTtCX6vpuM';
const LIST_HEADERS=['id','owner_id','game_id','server_id','kind','title','description','quantity','total_price','divisible','contact_url','status','created_at','updated_at','expires_at','handle','nickname','applied_trade_ids'];
const TABLES={listings:'거래목록',users:'내부계정',sessions:'내부세션',trades:'내부거래',favorites:'내부관심',reports:'내부신고'};
function setup(){
 const props=PropertiesService.getScriptProperties();
 if(!props.getProperty('BRIDGE_KEY'))props.setProperty('BRIDGE_KEY',Utilities.getUuid()+Utilities.getUuid());
 const ss=SpreadsheetApp.openById(STORE_ID);
 Object.keys(TABLES).forEach(t=>{let s=ss.getSheetByName(TABLES[t]);if(!s)s=ss.insertSheet(TABLES[t]);if(s.getLastRow()===0)s.appendRow(t==='listings'?LIST_HEADERS:['id','updated_at','payload']);s.setFrozenRows(1);});
 console.log('Set SHEETS_WEBAPP_URL to the deployed /exec URL in Render Environment.');
 console.log('Set SHEETS_BRIDGE_KEY to the following PRIVATE value in Render Environment (not in chat or GitHub):');
 console.log(props.getProperty('BRIDGE_KEY'));
}
function doGet(){return output_({ok:false,status:405,error:'Server-authenticated POST only.'});}
function output_(data){return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);}
function need_(condition,message,status){if(!condition){const e=new Error(message);e.status=status||400;throw e;}}
function same_(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
let ACTIVE_STORE,ROW_CACHE;
function doPost(e){
 ACTIVE_STORE=null;ROW_CACHE={};
 let lock;
 try{
  need_(e&&e.postData&&e.postData.contents.length<=65536,'Request too large',413);
  const req=JSON.parse(e.postData.contents),key=PropertiesService.getScriptProperties().getProperty('BRIDGE_KEY');
  need_(key&&same_(req.key,key),'Unauthorized bridge request',403);
  need_(TABLES[req.table]||req.action==='tradeAction','Unknown table');
  if(['list','get','sessionUser'].includes(req.action))return output_({ok:true,result:operation_(req)});
  lock=LockService.getScriptLock();need_(lock.tryLock(5000),'요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);
  const result=operation_(req);
  SpreadsheetApp.flush();
  return output_({ok:true,result});
 }catch(err){return output_({ok:false,status:err.status||500,error:err.status?err.message:'시트 처리 중 오류가 발생했습니다.'});}
 finally{if(lock&&lock.hasLock())lock.releaseLock();}
}
function sheet_(table){ACTIVE_STORE=ACTIVE_STORE||SpreadsheetApp.openById(STORE_ID);return ACTIVE_STORE.getSheetByName(TABLES[table]);}
function rows_(table){
 ROW_CACHE=ROW_CACHE||{};if(ROW_CACHE[table])return ROW_CACHE[table];
 const s=sheet_(table),last=s.getLastRow();need_(last<=1001,'저장소 용량 확인이 필요합니다.',503);if(last<2)return [];
 const width=table==='listings'?LIST_HEADERS.length:3;
 return ROW_CACHE[table]=s.getRange(2,1,last-1,width).getValues().map((row,i)=>{
  if(table!=='listings'){try{return {row:i+2,data:JSON.parse(row[2])};}catch(_){return {row:i+2,data:null};}}
  const data={};LIST_HEADERS.forEach((h,j)=>data[h]=row[j] instanceof Date?row[j].toISOString():row[j]);return {row:i+2,data};
 }).filter(x=>x.data&&x.data.id);
}
function safe_(v){return typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v;}
function put_(table,data){
 need_(data&&typeof data.id==='string'&&data.id.length<=128,'Invalid record');
 const s=sheet_(table),existing=rows_(table).find(x=>x.data.id===data.id);
 need_(existing||s.getLastRow()<1001,'접수 한도에 도달했습니다. 운영자에게 문의해 주세요.',503);
 const values=table==='listings'?LIST_HEADERS.map(h=>safe_(data[h]??'')):[safe_(data.id),new Date().toISOString(),JSON.stringify(data)];
 s.getRange(existing?existing.row:s.getLastRow()+1,1,1,values.length).setValues([values]);delete ROW_CACHE[table];return data;
}
function listingSave_(data){
 const all=rows_('listings').map(x=>x.data),old=all.find(x=>x.id===data.id),now=Date.now();
 need_(!old||old.owner_id===data.owner_id,'다른 사람의 매물은 수정할 수 없습니다.',403);
 if(old&&data.expected_updated_at)need_(String(data.expected_updated_at)===String(old.updated_at),'다른 요청으로 매물이 변경됐습니다. 새로고침해 주세요.',409);
 if(data.status==='active'){
  need_(!all.some(x=>x.id!==data.id&&x.owner_id===data.owner_id&&x.game_id===data.game_id&&Number(x.server_id)===Number(data.server_id)&&x.status==='active'&&Date.parse(x.expires_at)>now),'계정당 게임·서버별 활성 매물은 1개만 등록할 수 있습니다.',409);
  need_(all.filter(x=>x.owner_id===data.owner_id&&x.status==='active'&&Date.parse(x.expires_at)>now&&x.id!==data.id).length<5,'동시에 등록할 수 있는 활성 매물은 최대 5개입니다.',429);
 }
 if(!old)need_(all.filter(x=>x.owner_id===data.owner_id&&Date.parse(x.created_at)>now-86400000).length<10,'신규 등록은 하루 10회까지 가능합니다.',429);
 const cache=CacheService.getScriptCache(),k='listing:'+data.owner_id,rate=Number(cache.get(k)||0);
 need_(rate<30,'매물 변경 요청이 많습니다. 잠시 후 다시 시도해 주세요.',429);cache.put(k,String(rate+1),3600);
 if(old)data.created_at=old.created_at;
 return put_('listings',data);
}
function tradeAction_(req){
 const t=rows_('trades').find(x=>x.data.id===req.id)?.data;
 need_(t&&(t.owner_id===req.user_id||t.requester_id===req.user_id),'거래 당사자만 처리할 수 있습니다.',403);
 const own=t.owner_id===req.user_id,action=req.data.action,now=new Date().toISOString();
 need_(t.owner_id!==t.requester_id,'본인과 거래할 수 없습니다.',400);
 if(action==='accept'){need_(own&&t.status==='requested','작성자가 대기 요청을 수락할 수 있습니다.',409);t.status='accepted';t.accepted_at=t.accepted_at||now;}
 else if(action==='cancel'){need_(['requested','accepted','cancelled'].includes(t.status),'진행 중인 거래만 취소할 수 있습니다.',409);t.status='cancelled';}
 else if(action==='dispute'){need_(['accepted','completed','disputed'].includes(t.status),'거래 상태를 확인해 주세요.',409);t.status='disputed';}
 else if(action==='confirm'){
  if(t.status==='completed')return t;
  need_(t.status==='accepted','수락된 거래만 확인할 수 있습니다.',409);
  t[own?'owner_confirmed':'requester_confirmed']=true;
  const stamp=own?'owner_confirmed_at':'requester_confirmed_at';t[stamp]=t[stamp]||now;
  if(t.owner_confirmed&&t.requester_confirmed){
   const l=rows_('listings').find(x=>x.data.id===t.listing_id)?.data;
   need_(l&&l.status!=='hidden','매물 상태를 확인해 주세요.',409);
   const applied=JSON.parse(l.applied_trade_ids||'[]');if(applied.includes(t.id)){t.status='completed';t.completed_at=t.completed_at||l.updated_at||now;t.updated_at=now;return put_('trades',t);}need_(Number(l.quantity)>=Number(t.quantity),'매물 잔여 수량을 확인해 주세요.',409);const total=Number(l.quantity),remaining=total-Number(t.quantity);
   l.total_price=remaining?Math.round(Number(l.total_price)*remaining/total):0;l.quantity=remaining;
   l.applied_trade_ids=JSON.stringify(applied.concat(t.id));if(!remaining)l.status='closed';l.updated_at=new Date().toISOString();put_('listings',l);t.status='completed';t.completed_at=t.completed_at||now;
  }
 }else need_(false,'Invalid trade action');
 t.updated_at=now;
 return put_('trades',t);
}
function operation_(r){
 if(r.action==='sessionUser'){const s=rows_('sessions').find(x=>x.data.id===r.id)?.data;if(!s||s.purpose||Date.parse(s.expires_at)<=Date.now())return null;const u=rows_('users').find(x=>x.data.id===s.user_id)?.data;return u&&!u.suspended_at&&u.kakao_subject?u:null;}
 if(r.action==='oauthConsume'){
  const entry=rows_('sessions').find(x=>x.data.id===r.id);
  need_(entry&&entry.data.purpose==='kakao'&&same_(entry.data.browser_hash,r.browser_hash)&&Date.parse(entry.data.expires_at)>Date.now(),'로그인 요청이 만료됐습니다.',400);
  sheet_('sessions').deleteRow(entry.row);delete ROW_CACHE.sessions;return entry.data;
 }
 if(r.action==='kakaoUser'){
  need_(typeof r.subject==='string'&&/^[a-f0-9]{64}$/.test(r.subject),'Invalid identity');
  const all=rows_('users').map(x=>x.data),existing=all.find(x=>x.kakao_subject===r.subject);
  if(r.target_user_id){
   const target=all.find(x=>x.id===r.target_user_id);need_(target&&!target.suspended_at,'연결할 계정을 확인해 주세요.',403);
   need_(!existing||existing.id===target.id,'다른 사이트 계정에 연결된 카카오 계정입니다.',409);
   need_(!target.kakao_subject||target.kakao_subject===r.subject,'이미 다른 카카오 계정이 연결되어 있습니다.',409);
   return put_('users',{...target,kakao_subject:r.subject,kakao_linked_at:new Date().toISOString()});
  }
  if(existing){need_(!existing.suspended_at,'이용이 제한된 계정입니다.',403);return existing;}
  need_(all.length<500,'가입 접수 한도입니다.',503);
  need_(r.data&&r.data.role==='member'&&!all.some(x=>x.id===r.data.id||x.handle===r.data.handle),'계정 생성을 다시 시도해 주세요.',409);
  return put_('users',{...r.data,kakao_subject:r.subject,kakao_linked_at:new Date().toISOString()});
 }

 if(r.action==='list')return rows_(r.table).map(x=>x.data);
 if(r.action==='get')return rows_(r.table).find(x=>x.data.id===r.id)?.data||null;
 if(r.action==='put'){
  if(r.table==='users'){const all=rows_('users').map(x=>x.data),old=all.find(x=>x.id===r.data.id);need_(old||all.length<500,'가입 접수 한도입니다.',503);need_(!all.some(x=>x.id!==r.data.id&&x.handle===r.data.handle),'이미 등록된 아이디입니다.',409);}
  if(r.table==='sessions'){const s=sheet_('sessions');rows_('sessions').filter(x=>Date.parse(x.data.expires_at)<Date.now()).sort((a,b)=>b.row-a.row).forEach(x=>s.deleteRow(x.row));delete ROW_CACHE.sessions;}
  if(r.table==='trades'){const all=rows_('trades').map(x=>x.data),old=all.find(x=>x.id===r.data.id);need_(r.data.owner_id&&r.data.requester_id&&r.data.owner_id!==r.data.requester_id,'본인과 거래할 수 없습니다.');if(old)need_(['owner_id','requester_id','listing_id','quantity','price','kind','game_id','server_id'].every(k=>old[k]===r.data[k]),'거래 당사자와 조건은 변경할 수 없습니다.',409);need_(!all.some(x=>x.id!==r.data.id&&x.listing_id===r.data.listing_id&&x.requester_id===r.data.requester_id&&['requested','accepted'].includes(x.status)),'이미 진행 중인 거래 요청이 있습니다.',409);}
  if(r.table==='listings')return listingSave_(r.data);
  if(r.table==='users'){const old=rows_('users').find(x=>x.data.id===r.data.id)?.data;if(old?.kakao_subject){r.data.kakao_subject=old.kakao_subject;r.data.kakao_linked_at=old.kakao_linked_at;}}
  return put_(r.table,r.data);
 }
 if(r.action==='remove'){const entry=rows_(r.table).find(x=>x.data.id===r.id);if(entry){sheet_(r.table).deleteRow(entry.row);delete ROW_CACHE[r.table];}return {ok:true};}
 if(r.action==='listingSave')return listingSave_(r.data);
 if(r.action==='tradeAction')return tradeAction_(r);
 need_(false,'Unknown action');
}
