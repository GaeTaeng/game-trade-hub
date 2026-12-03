import {test,expect} from '@playwright/test';
import {SERVERS} from '../../public/servers.js';
test('public profiles show mutual counterpart links and repeat counts without amounts',async({page})=>{
 const users={seller:{id:'a',handle:'seller',nickname:'탱슈',created_at:'2026-12-01T00:00:00Z'},buyer:{id:'b',handle:'buyer',nickname:'깨비상인',created_at:'2026-12-02T00:00:00Z'}};
 await page.route('**/preview-config.js',route=>route.fulfill({contentType:'text/javascript',body:'window.PREVIEW_MODE = false;'}));
 await page.route('**/api/meta',route=>route.fulfill({json:{games:[{slug:'dokkaebi',name:'도깨비의 세계'}],servers:SERVERS,ready:true,beta:true,storage:'sheets',auth:{kakao:true,kakaoOnly:true}}}));
 await page.route('**/api/me',route=>route.fulfill({json:{user:null}}));
 await page.route('**/api/users/*',route=>{
  const own=new URL(route.request().url()).pathname.endsWith('/seller')?'seller':'buyer',other=own==='seller'?'buyer':'seller';
  return route.fulfill({json:{user:users[own],stats:{confirmed:3,partners:1},listings:[],history:{records:[{id:'receipt-1',counterparty:users[other],direction:own==='seller'?'sell':'buy',game_name:'도깨비의 세계',server_name:'이세3',completed_at:'2026-12-03T07:00:00Z',partner_trades:3,mutual_confirmed:true}],total:3,page:1,page_size:20}}});
 });
 await page.goto('http://127.0.0.1:3200/u/seller');
 await expect(page.getByRole('heading',{name:'서로 확인한 거래 이력'})).toBeVisible();
 await expect(page.locator('.public-trade')).toContainText('이세3');
 await expect(page.locator('.public-trade')).toContainText('이 상대와 3회');
 await expect(page.locator('.public-trade')).not.toContainText('원');
 await page.getByRole('link',{name:'깨비상인',exact:true}).click();
 await expect(page).toHaveURL(/\/u\/buyer$/);
 await expect(page.getByRole('heading',{name:'깨비상인',exact:true})).toBeVisible();
 await expect(page.locator('.public-trade .trade-partner')).toHaveText('탱슈');
 await expect(page.locator('.public-trade')).toContainText('구매');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
