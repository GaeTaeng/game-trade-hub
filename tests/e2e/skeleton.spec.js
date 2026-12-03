import {test,expect} from '@playwright/test';
import {SERVERS} from '../../public/servers.js';
test('slow data keeps a skeleton layout and Sheets login offers Kakao only',async({page})=>{
 await page.route('**/preview-config.js',route=>route.fulfill({contentType:'text/javascript',body:'window.PREVIEW_MODE = false;'}));
 await page.route('**/api/meta',async route=>{await new Promise(r=>setTimeout(r,650));await route.fulfill({json:{games:[{slug:'dokkaebi',name:'도깨비의 세계'}],servers:SERVERS,ready:true,beta:true,storage:'sheets',auth:{kakao:true,kakaoOnly:true}}});});
 await page.route('**/api/me',route=>route.fulfill({json:{user:null}}));
 await page.route('**/api/listings*',async route=>{await new Promise(r=>setTimeout(r,650));await route.fulfill({json:{listings:[],total:0,page:1}});});
 await page.goto('http://127.0.0.1:3200/');
 await expect(page.getByRole('status',{name:'데이터를 불러오는 중'})).toBeVisible();
 await expect(page.locator('.sk-row')).toHaveCount(5);
 await expect(page.getByRole('heading',{name:'아직 등록된 매물이 없어요'})).toBeVisible();
 await page.getByRole('button',{name:'로그인',exact:true}).click();
 await expect(page.getByRole('heading',{name:'카카오로 시작하기'})).toBeVisible();
 await expect(page.getByRole('button',{name:'카카오 로그인',exact:true})).toBeVisible();
 await expect(page.locator('#modal input[name="handle"],#modal input[type="password"]')).toHaveCount(0);
});
