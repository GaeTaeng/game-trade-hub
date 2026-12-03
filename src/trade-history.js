import {SERVERS} from '../public/servers.js';
export function confirmedTrades(trades){
 const seen=new Set();
 return trades.filter(t=>{
  if(!t?.id||seen.has(t.id)||t.status!=='completed'||t.owner_confirmed!==true||t.requester_confirmed!==true||!t.owner_id||!t.requester_id||t.owner_id===t.requester_id)return false;
  seen.add(t.id);return true;
 });
}
export function publicTradeHistory({trades,users,listings,userId,page=1}){
 const confirmed=confirmedTrades(trades).filter(t=>t.owner_id===userId||t.requester_id===userId);
 const counterpart=t=>t.owner_id===userId?t.requester_id:t.owner_id,counts=new Map();
 confirmed.forEach(t=>counts.set(counterpart(t),(counts.get(counterpart(t))||0)+1));
 const userMap=new Map(users.map(u=>[u.id,u])),listingMap=new Map(listings.map(l=>[l.id,l]));
 const safeDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;
 confirmed.sort((a,b)=>Date.parse(b.completed_at||b.updated_at||b.created_at||0)-Date.parse(a.completed_at||a.updated_at||a.created_at||0)||a.id.localeCompare(b.id));
 const pageSize=20,maxPage=Math.max(1,Math.ceil(confirmed.length/pageSize)),currentPage=Math.min(maxPage,Math.max(1,Math.floor(Number(page))||1));
 const records=confirmed.slice((currentPage-1)*pageSize,currentPage*pageSize).map(t=>{
  const other=userMap.get(counterpart(t)),l=listingMap.get(t.listing_id),server=SERVERS.find(s=>s.id===Number(t.server_id??l?.server_id));
  const kind=t.kind||l?.kind,own=t.owner_id===userId;
  return {id:t.id,counterparty:other&&!other.suspended_at?{handle:other.handle,nickname:other.nickname,created_at:other.created_at}:null,
   direction:kind==='sell'?(own?'sell':'buy'):kind==='buy'?(own?'buy':'sell'):null,
   game_name:(t.game_id||l?.game_id)==='dokkaebi'?'도깨비의 세계':'게임 정보 미기록',
   server_name:server?.name||'서버 정보 미기록',completed_at:safeDate(t.completed_at),
   partner_trades:counts.get(counterpart(t)),mutual_confirmed:true};
 });
 return {stats:{confirmed:confirmed.length,partners:counts.size},history:{records,total:confirmed.length,page:currentPage,page_size:pageSize}};
}
