import {test,expect} from '@playwright/test';
test('database-free preview displays examples, closes writes and enforces one listing',async({browser},info)=>{
 const context=await browser.newContext({baseURL:'http://127.0.0.1:3200',viewport:info.project.use.viewport});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#preview-banner')).toContainText('현재 등록은 실제 시트에 저장되지 않습니다.');await expect(page.getByText('[예시] 사냥 금전 3만, 분할 거래 가능',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'시작하기',exact:true}).click();await page.getByRole('button',{name:'판매자 체험',exact:true}).click();
 await page.goto('/new'); // Full navigation intentionally resets volatile demo state.
 await expect(page.getByRole('button',{name:'로그인',exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'계정 전환',exact:true}).click();await page.getByRole('button',{name:'판매자 체험',exact:true}).click();
 await expect(page.getByRole('heading',{name:'새 매물 등록'})).toBeVisible();
 await expect(page.getByLabel('서버',{exact:true}).locator('option')).toHaveCount(49);await page.getByLabel('서버',{exact:true}).selectOption({label:'이세3'});await expect(page.getByLabel('서버',{exact:true})).not.toHaveValue('');
 await page.getByLabel('서버',{exact:true}).selectOption({label:'백운1'});
 await page.getByLabel('매물 제목').fill('중복 등록 차단 체험');await page.getByLabel('재화 수량').fill('1000');await page.getByLabel('총 거래 금액 · 원').fill('800');
 await page.getByRole('button',{name:'무료로 매물 등록'}).click();await expect(page.locator('.form-error')).toContainText('활성 매물 1개');
 const response=await context.request.post('/api/listings',{data:{title:'malicious shared write'}});expect(response.status()).toBe(405);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
 await page.screenshot({path:'test-results/preview-'+info.project.name+'.png',fullPage:true});await context.close();
});
