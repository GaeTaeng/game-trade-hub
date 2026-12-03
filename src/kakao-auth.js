import {randomUUID, timingSafeEqual} from 'node:crypto';
import {assert,hash,token} from './domain.js';
export function appendCookie(res,value){const old=res.getHeader('Set-Cookie');res.setHeader('Set-Cookie',[...(Array.isArray(old)?old:old?[old]:[]),value]);}
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function createKakaoAuth({env,origin,bridge,current,login,reply,limit,fetcher=fetch}){
 const enabled=env.KAKAO_LOGIN_ENABLED==='true'&&!!env.KAKAO_REST_API_KEY;
 const secure=origin.startsWith('https:'),callback=origin+'/api/auth/kakao/callback';
 const cookie=(value,age)=>'kakao_flow='+value+'; Path=/api/auth/kakao; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':'');
 async function json(url,options){const r=await fetcher(url,{...options,signal:AbortSignal.timeout(15000)});assert(r.ok,'카카오 인증에 실패했습니다. 다시 시도해 주세요.',502);return r.json();}
 const redirect=(res,path)=>{res.writeHead(303,{Location:path,'Cache-Control':'no-store'});res.end();};
 return {enabled,async handle(req,res,url,b,u){
  const path=url.pathname.replace(/^\/api/,'');
  if(path==='/auth/kakao/start'&&req.method==='POST'){
   assert(enabled,'카카오 로그인 연결을 준비 중입니다.',503);
   assert(b.link!==true,'카카오 계정으로 로그인해 주세요.',403);const linking=false;assert(!linking||u,'기존 계정에 로그인한 후 연결해 주세요.',401);
   assert(linking||b.agree===true,'이용약관과 개인정보 안내를 확인해 주세요.');
   limit('kakao-start',300,60000);
   const state=token(),binding=token(),stateId='oauth_'+hash(state);
   await bridge('put','sessions',{data:{id:stateId,purpose:'kakao',browser_hash:hash(binding),target_user_id:linking?u.id:null,intent:linking?'link':'login',agreed:!linking,expires_at:new Date(Date.now()+600000).toISOString()}});
   appendCookie(res,cookie(binding,600));
   const authorization=new URL('https://kauth.kakao.com/oauth/authorize');
   authorization.search=new URLSearchParams({client_id:env.KAKAO_REST_API_KEY,redirect_uri:callback,response_type:'code',state,prompt:'select_account'}).toString();
   reply(res,200,{url:authorization.href});return true;
  }
  if(path!=='/auth/kakao/callback'||req.method!=='GET')return false;
  appendCookie(res,cookie('',0));
  try{
   assert(enabled,'카카오 로그인 연결을 준비 중입니다.',503);
   const state=url.searchParams.get('state'),binding=(req.headers.cookie||'').match(/(?:^|;\s*)kakao_flow=([A-Za-z0-9_-]+)/)?.[1];
   assert(state&&/^[A-Za-z0-9_-]{43}$/.test(state)&&binding&&/^[A-Za-z0-9_-]{43}$/.test(binding),'로그인 요청을 다시 시작해 주세요.',400);
   const stateId='oauth_'+hash(state),pending=await bridge('get','sessions',{id:stateId});
   assert(pending&&same(pending.browser_hash,hash(binding)),'로그인 요청을 다시 시작해 주세요.',400);
   const flow=await bridge('oauthConsume','sessions',{id:stateId,browser_hash:hash(binding)});
   assert(flow&&flow.purpose==='kakao'&&Date.parse(flow.expires_at)>Date.now(),'로그인 요청이 만료됐습니다.',400);
   if(url.searchParams.has('error'))return redirect(res,'/?auth_error=kakao_cancelled'),true;
   const code=url.searchParams.get('code');assert(code&&code.length<=2048,'인가 코드가 없습니다.');
   let target=null;
   if(flow.intent==='link'){target=await current(req);assert(target&&target.id===flow.target_user_id,'연결을 시작한 계정으로 다시 로그인해 주세요.',401);}
   else assert(flow.intent==='login'&&flow.agreed===true,'가입 동의를 확인해 주세요.',400);
   const body=new URLSearchParams({grant_type:'authorization_code',client_id:env.KAKAO_REST_API_KEY,redirect_uri:callback,code,state});
   if(env.KAKAO_CLIENT_SECRET)body.set('client_secret',env.KAKAO_CLIENT_SECRET);
   const tokens=await json('https://kauth.kakao.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=utf-8'},body});
   assert(typeof tokens.access_token==='string'&&tokens.access_token.length<4096,'카카오 인증 응답을 확인해 주세요.',502);
   const profile=await json('https://kapi.kakao.com/v2/user/me',{headers:{Authorization:'Bearer '+tokens.access_token}});
   assert(Number.isSafeInteger(profile.id)&&profile.id>0,'카카오 계정을 확인할 수 없습니다.',502);
   const subject=hash(env.KAKAO_REST_API_KEY+':'+profile.id);
   const user=await bridge('kakaoUser','users',{subject,target_user_id:target?.id||null,data:{id:randomUUID(),handle:'k_'+token().slice(0,20).toLowerCase(),nickname:'도사'+token().slice(0,6),bio:'',role:'member',password_hash:null,recovery_hash:null,created_at:new Date().toISOString()}});
   assert(user&&!user.suspended_at,'이용이 제한된 계정입니다.',403);
   await login(res,user);
   redirect(res,'/me?auth='+ (target?'kakao_linked':'kakao_login'));return true;
  }catch{redirect(res,'/?auth_error=kakao_failed');return true;}
 }};
}
