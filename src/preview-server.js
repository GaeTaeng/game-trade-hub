// No database imports, credentials, shared state, or writable endpoints.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createSheetsApi} from './sheets-api.js';
const files={'/servers.js':['servers.js','text/javascript'],'/app.js':['app.js','text/javascript'],'/demo.js':['demo.js','text/javascript'],'/styles.css':['styles.css','text/css'],'/icon.svg':['icon.svg','image/svg+xml']};
export async function createPreview(env=process.env,options={}){
 const sheetsEnabled=!!(env.SHEETS_WEBAPP_URL&&env.SHEETS_BRIDGE_KEY);
 const sheetsApi=sheetsEnabled?createSheetsApi(env,options):null;
 const html=(await readFile(new URL('../public/index.html',import.meta.url),'utf8')).replaceAll('{{TITLE}}',sheetsEnabled?'모아장터 · 도깨비의 세계 거래 장터':'모아장터 · 서비스 체험').replaceAll('{{DESCRIPTION}}',sheetsEnabled?'도깨비의 세계 전체 서버의 금전 거래 매물을 등록하고 오픈채팅으로 연락하세요. 매물 등록·조회 무료.':'DB 없이 둘러보는 게임 거래 서비스 제안입니다. 모든 매물과 계정은 체험용 예시입니다.').replaceAll('{{URL}}','/');
 const assets=new Map(await Promise.all(Object.entries(files).map(async([path,[file,type]])=>[path,{body:await readFile(new URL('../public/'+file,import.meta.url)),type}])));
 return http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'");
  const p=new URL(req.url,'http://preview.local').pathname;
  if(p.startsWith('/api/')&&sheetsApi)return sheetsApi(req,res);
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{'Allow':'GET, HEAD','Content-Type':'application/json','Connection':'close'});res.end(JSON.stringify({error:'체험 사이트에는 서버 저장 기능이 없습니다.'}));return;}
  let body,type,status=200;
  if(p==='/healthz'){body=JSON.stringify({ok:true,mode:sheetsEnabled?'google-sheets':'preview',database:false,writable:sheetsEnabled});type='application/json';}
  else if(p==='/preview-config.js'){body='window.PREVIEW_MODE = '+(!sheetsEnabled)+';';type='text/javascript';}
  else if(p==='/robots.txt'){body='User-agent: *\nDisallow: /\n';type='text/plain';}
  else if(p.startsWith('/api/')){status=404;body=JSON.stringify({error:'공용 데이터 API는 연결하지 않았습니다.'});type='application/json';}
  else if(assets.has(p)){({body,type}=assets.get(p));}
  else if(/^\/(?:listings\/[a-f0-9-]{36}|u\/[a-z0-9_-]+|new|me|trades|admin|guide|terms|privacy)?$/.test(p)){body=html;type='text/html';}
  else{status=404;body='페이지를 찾을 수 없습니다.';type='text/plain';}
  res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:body);
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const server=await createPreview();server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Database-free preview ready'));process.on('SIGTERM',()=>server.close());}
