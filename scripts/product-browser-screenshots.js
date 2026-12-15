async (page) => {
  const meta = await page.evaluate(() => JSON.parse(localStorage.getItem('product_e2e_meta')));
  const login = async (email) => (await (await page.request.post('http://localhost:8088/api/auth/login', {data: {email, password: 'DemoOnly!2026'}})).json()).data.token;
  const employer = await login('employer@demo.example.test');
  const admin = await login('admin@demo.example.test');
  const screenshots = [];
  for (const [name, width, height] of [['desktop',1440,900],['tablet',768,1024],['mobile',390,844]]) {
    await page.setViewportSize({width,height});
    for (const [role, token, route, selector] of [
      ['candidate',meta.candidateToken,`/jobs/${meta.jobId}`,'[data-testid="job-detail"]'],
      ['employer',employer,`/employer/jobs/${meta.jobId}/applicants`,'#employer-main-content h1'],
      ['admin',admin,'/admin/companies','h1'],
    ]) {
      await page.evaluate(({token,theme}) => { localStorage.setItem('token',token);localStorage.setItem('jobportal_theme',theme);}, {token,theme:name==='mobile'?'dark':'light'});
      await page.goto('http://localhost:5173'+route);
      await page.locator(selector).first().waitFor();
      if (role==='candidate') {
        await page.getByRole('button',{name:'Phân tích CV',exact:true}).click();
        await page.getByTestId('match-evidence').waitFor({timeout:60000});
      } else if (role==='employer' && name==='desktop') {
        await page.getByRole('button',{name:'Phân tích và xếp hạng',exact:true}).click();
        await page.getByTestId('ranked-applicant').first().waitFor({timeout:180000});
        await page.getByTestId('ranked-applicant').first().locator('summary').click();
      } else if(role==='admin') {
        await page.getByRole('heading',{name:'Fictional Demo Labs',exact:true}).waitFor();
      }
      const path=`output/playwright/product-${role}-${name}.png`;
      await page.screenshot({path,fullPage:true});screenshots.push(path);
    }
  }
  return {screenshots};
}
