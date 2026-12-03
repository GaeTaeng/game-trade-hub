import {test,expect} from '@playwright/test';
test('two real accounts publish, request and confirm a trade',async({browser},info)=>{
 const seller=await browser.newContext({baseURL:'http://127.0.0.1:3100',viewport:info.project.use.viewport}),buyer=await browser.newContext({baseURL:'http://127.0.0.1:3100',viewport:info.project.use.viewport});
 const sp=await seller.newPage(),bp=await buyer.newPage();const suffix=Date.now().toString(36)+info.project.name.slice(0,1);
 async function register(page,handle,nick){
  await page.goto('/');await page.getByRole('button',{name:'시작하기',exact:true}).click();
  await page.getByLabel('아이디',{exact:true}).fill(handle);await page.getByLabel('닉네임',{exact:true}).fill(nick);await page.getByLabel('비밀번호',{exact:true}).fill('Testing password 123!');
  await page.getByRole('checkbox').check();await page.getByRole('button',{name:'계정 만들기'}).click();
  await expect(page.getByTestId('recovery')).toBeVisible();await page.getByRole('button',{name:'보관했습니다'}).click();
 }
 await sp.goto('/');await sp.screenshot({path:'test-results/market-'+info.project.name+'.png',fullPage:true});
 const errors=[];sp.on('pageerror',e=>errors.push(e.message));bp.on('pageerror',e=>errors.push(e.message));
 await register(sp,'seller_'+suffix,'판매테스터');await sp.goto('/new');
 await expect(sp.getByRole('heading',{name:'새 매물 등록',exact:true})).toBeVisible();
 await sp.getByLabel('서버',{exact:true}).selectOption({label:'백운1'});
 await sp.getByLabel('매물 제목').fill('브라우저 테스트 금전 판매 '+suffix);
 await sp.getByLabel('재화 수량').fill('30000');await sp.getByLabel('총 거래 금액 · 원').fill('24000');
 await sp.getByLabel('연락할 오픈채팅 주소').fill('https://open.kakao.com/o/testing');
 await sp.getByLabel('거래 설명').fill('클라우드 브라우저에서 생성한 테스트 전용 매물입니다.');
 await sp.getByRole('button',{name:'무료로 매물 등록'}).click();
 await expect(sp).toHaveURL(/\/listings\//);const listingURL=sp.url();
 await expect(sp.getByRole('heading',{name:'브라우저 테스트 금전 판매 '+suffix})).toBeVisible();
 await register(bp,'buyer_'+suffix,'구매테스터');await bp.goto(listingURL);
 await bp.getByRole('button',{name:'거래 요청·기록 남기기'}).click();await bp.getByRole('button',{name:'요청 보내기'}).click();
 await expect(bp.getByText('수락 대기',{exact:true})).toBeVisible();
 await sp.goto('/trades');await sp.getByRole('button',{name:'요청 수락'}).first().click();await sp.getByRole('button',{name:'확인하고 처리'}).click();
 await sp.getByRole('button',{name:'내 거래 완료 확인',exact:true}).first().click();await sp.getByRole('button',{name:'확인하고 처리'}).click();
 await bp.reload();await bp.getByRole('button',{name:'내 거래 완료 확인',exact:true}).first().click();await bp.getByRole('button',{name:'확인하고 처리'}).click();
 await expect(bp.getByText('양측 완료 확인',{exact:true})).toBeVisible();
 await sp.goto('/u/seller_'+suffix);await expect(sp.getByText('서로 다른 거래 상대',{exact:true})).toBeVisible();
 expect(await sp.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 expect(errors).toEqual([]);
 await seller.close();await buyer.close();
});
