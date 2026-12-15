async (page) => {
  await page.setViewportSize({width: 1440, height: 900});
  const results = [];
  const check = (name, value) => { if (!value) throw new Error(name); results.push(name); };
  const meta = await page.evaluate(() => JSON.parse(localStorage.getItem('product_e2e_meta')));
  await page.evaluate(() => localStorage.removeItem('token'));
  await page.goto('http://localhost:5173/login');
  await page.locator('input[type=email]').fill('admin@demo.example.test');
  await page.locator('input[type=password]').fill('DemoOnly!2026');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/admin');
  await page.locator('h1').first().waitFor();
  check('admin_login_UI', true);
  const adminToken = await page.evaluate(() => localStorage.getItem('token'));
  await page.goto('http://localhost:5173/admin/users');
  await page.getByTestId('admin-users-search').fill('candidate@demo.example.test');
  await page.getByText('Demo Candidate', {exact: true}).first().waitFor();
  check('admin_users_UI', true);
  await page.goto('http://localhost:5173/admin/companies');
  await page.getByRole('heading', {name: 'Fictional Demo Labs', exact: true}).waitFor();
  await page.getByRole('button', {name: 'Ẩn khỏi danh bạ', exact: true}).click();
  await page.getByRole('button', {name: 'Hiện trong danh bạ', exact: true}).waitFor();
  await page.getByRole('button', {name: 'Hiện trong danh bạ', exact: true}).click();
  await page.getByRole('button', {name: 'Ẩn khỏi danh bạ', exact: true}).waitFor();
  check('admin_company_moderation_UI', true);
  await page.screenshot({path: 'output/playwright/product-admin-desktop.png', fullPage: true});
  await page.goto('http://localhost:5173/admin/jobs');
  // Reset only this script's fictional test job so the moderation check is repeatable.
  await page.request.patch(`http://localhost:8088/api/jobs/${meta.newJobId}/status`, {headers: {Authorization: `Bearer ${adminToken}`}, data: {approvalStatus: 'pending'}});
  await page.reload();
  const jobRow = page.locator('tr').filter({hasText: meta.newJobTitle || 'Fictional UI role edited'}).first();
  await jobRow.waitFor();
  const approved = page.waitForResponse((response) => response.url().includes(`/api/jobs/`) && response.request().method() === 'PATCH');
  await jobRow.getByRole('button', {name: /Duyệt/}).click();
  check('admin_job_approval_UI', (await approved).ok());
  // Role pages and layout in all requested viewports, no mocked API responses.
  const employerLogin = await (await page.request.post('http://localhost:8088/api/auth/login', {data: {email: 'employer@demo.example.test', password: 'DemoOnly!2026'}})).json();
  for (const [name, width, height] of [['desktop', 1440, 900], ['tablet', 768, 1024], ['mobile', 390, 844]]) {
    await page.setViewportSize({width, height});
    for (const [role, token, route, selector] of [
      ['candidate', meta.candidateToken, `/jobs/${meta.jobId}`, '[data-testid="job-detail"]'],
      ['employer', employerLogin.data.token, `/employer/jobs/${meta.jobId}/applicants`, '#employer-main-content h1'],
      ['admin', adminToken, '/admin/companies', 'h1'],
    ]) {
      await page.evaluate((token) => localStorage.setItem('token', token), token);
      await page.goto('http://localhost:5173' + route);
      await page.locator(selector).first().waitFor();
      check(`${role}_${name}_no_page_overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      if (name !== 'desktop') await page.screenshot({path: `output/playwright/product-${role}-${name}.png`, fullPage: true});
    }
  }
  await page.evaluate((token) => {localStorage.setItem('token', token); localStorage.setItem('jobportal_theme', 'dark');}, meta.candidateToken);
  await page.goto('http://localhost:5173/dashboard#applications');
  await page.getByText('Demo Data Engineer', {exact: true}).first().waitFor();
  check('candidate_updated_status_visible', (await page.locator('body').innerText()).includes('Vào danh sách rút gọn'));
  check('dark_mode_retained', await page.locator('html').evaluate((node) => node.classList.contains('dark')));
  // A candidate cannot open admin management through a direct URL.
  await page.goto('http://localhost:5173/admin/companies');
  await page.getByText('Khu vực này chỉ dành cho quản trị viên.', {exact: true}).waitFor();
  check('browser_admin_content_not_exposed', await page.getByRole('heading', {name: 'Fictional Demo Labs', exact: true}).count() === 0);
  check('browser_role_route_guard', true);
  return {phase: 'admin-responsive', checks: results};
}
