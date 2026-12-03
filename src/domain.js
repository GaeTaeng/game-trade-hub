import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt=promisify(scryptCb);
export class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
export function assert(ok,message='요청을 확인해 주세요.',status=400){if(!ok)throw new HttpError(status,message);}
export function text(value,max,min=0){assert(typeof value==='string'&&value.trim().length>=min&&value.trim().length<=max,'입력 길이를 확인해 주세요.');return value.trim();}
export function integer(value,max=1_000_000_000,min=1){assert(typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max,'수량과 금액은 허용 범위의 정수로 입력해 주세요.');return value;}
export function contact(value){const s=text(value,200,1);let u;try{u=new URL(s);}catch{throw new HttpError(400,'오픈채팅 주소를 확인해 주세요.');}assert(u.protocol==='https:'&&u.hostname==='open.kakao.com'&&!u.port&&!u.username&&!u.password&&/^\/o\/[A-Za-z0-9]+\/?$/.test(u.pathname)&&!u.search&&!u.hash,'https://open.kakao.com/o/ 형태의 주소만 등록할 수 있습니다.');return u.href;}
export function handle(value){const s=text(value,24,3).toLowerCase();assert(/^[a-z0-9][a-z0-9_-]{2,23}$/.test(s),'아이디는 영문 소문자·숫자·_·- 3~24자로 입력해 주세요.');assert(!['admin','administrator','support','operator','official','system'].includes(s),'사용할 수 없는 아이디입니다.');return s;}
export function password(value){assert(typeof value==='string'&&value.length>=12&&value.length<=128,'비밀번호는 12~128자로 설정해 주세요.');return value;}
export const hash=s=>createHash('sha256').update(s).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
export async function secretHash(value){const salt=randomBytes(16).toString('hex');const key=await scrypt(value,salt,64,{N:16384,r:8,p:1});return salt+':'+key.toString('hex');}
export async function secretVerify(value,encoded){if(typeof value!=='string'||!encoded||!encoded.includes(':'))return false;const [salt,key]=encoded.split(':');const bytes=Buffer.from(key,'hex');if(bytes.length!==64)return false;const actual=await scrypt(value,salt,64,{N:16384,r:8,p:1});return timingSafeEqual(actual,bytes);}
export function listingInput(b){assert(['sell','buy'].includes(b.kind),'삽니다/팝니다를 선택해 주세요.');return {kind:b.kind,game:text(b.game,40,1),server:integer(b.server,100000),title:text(b.title,70,3),description:text(b.description??'',1500),quantity:integer(b.quantity),total_price:integer(b.total_price),divisible:b.divisible===true,contact_url:contact(b.contact_url)};}
export function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function proportionalPrice(total,quantity,requested){return Math.max(1,Math.round(Number(total)*requested/Number(quantity)));}
