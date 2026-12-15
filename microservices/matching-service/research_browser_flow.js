async (page) => {
  const checks=[];
  for(const [device,width,height] of [['desktop',1440,900],['tablet',768,1024],['mobile',390,844]]) {
    await page.setViewportSize({width,height});
    await page.goto('http://127.0.0.1:8011/');
    await page.getByRole('button',{name:'Đánh giá CV',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Hoàn tất'}).waitFor();
    if(await page.locator('article').count()!==1)throw Error(device+' candidate result missing');
    await page.getByText('Bằng chứng và thành phần điểm',{exact:true}).click();
    if(!(await page.locator('pre').innerText()).includes('documentCoverage'))throw Error('Missing scorer evidence');
    await page.getByRole('combobox',{name:'CV hư cấu'}).selectOption('learning');
    await page.getByRole('button',{name:'Đánh giá CV',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Hoàn tất'}).waitFor();
    if(!(await page.locator('article h2').innerText()).includes('learning'))throw Error('Wrong selected fixture');
    await page.getByRole('combobox',{name:'Chế độ'}).selectOption('employer');
    if(await page.locator('#cv-label').isVisible())throw Error('Candidate selector not hidden in employer mode');
    await page.getByRole('button',{name:'Xếp hạng ứng viên'}).click();
    await page.getByRole('status').filter({hasText:'Hoàn tất'}).waitFor();
    if(await page.locator('article').count()!==3)throw Error(device+' ranking incomplete');
    const values=await page.locator('article h2').allTextContents();
    const scores=values.map(x=>Number(x.split('·')[1].split('/')[0]));
    if(scores.some((x,i)=>i>0&&x>scores[i-1]))throw Error('Not sorted');
    if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error(device+' horizontal overflow');
    await page.screenshot({path:'output/playwright/t0-final-'+device+'.png',fullPage:true});
    checks.push({device,candidate:true,learning:true,employerRanking:true,evidence:true,noHorizontalOverflow:true});
  }
  // Explicit failure state through a browser-routed 503; other flows use real services.
  await page.route('**/research/jobs/*/ranking',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'Simulated outage for UI error test'})}));
  await page.getByRole('button',{name:'Xếp hạng ứng viên'}).click();
  await page.getByRole('status').filter({hasText:'Không khả dụng'}).waitFor();
  if(await page.getByRole('button',{name:'Xếp hạng ứng viên'}).isDisabled())throw Error('Button not restored');
  await page.unroute('**/research/jobs/*/ranking');
  return {checks,errorState:true,errorStateUsesSimulated503:true};
}
