import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
});
try {
  const page = await browser.newPage();
  const skills = ['GRAMMAR_VOCAB', 'READING', 'LISTENING', 'WRITING', 'SPEAKING'];
  const candidates = skills.map((component, i) => ({
    component,
    version: 1,
    title: component,
    testId: 'test' + i,
    snapshotId: 'snapshot' + i,
  }));
  let saved;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let json = {};
    if (path.endsWith('/me'))
      json = { id: 'fixture', firstName: 'Admin', lastName: 'Test', role: 'ADMIN', status: 'ACTIVE' };
    if (path.endsWith('/admin/full-tests/set1/preview')) json = {id:'set1',title:'Full fixture',part_contents:{order:skills,components:candidates}};
    if (path.endsWith('/candidates')) json = candidates;
    if (path.endsWith('/admin/full-tests')) {
      if (route.request().method() === 'POST') saved = route.request().postDataJSON();
      json = { tests: [], total: 0 };
    }
    await route.fulfill({ json });
  });
  const url =
    'http://127.0.0.1:' + server.httpServer.address().port + '/admin/tests?skill=Full+Test&purpose=EXAM';
  await page.goto(url);
  await page.getByRole('button', { name: /Add new|Thêm mới/i }).click();
  for (const width of [1280, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await page.locator('form:has(table)').boundingBox();
    assert.ok(
      bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1,
      'Form exceeds viewport ' + width,
    );
  }
  const form = page.locator('form:has(table)');
  await form.locator('input[required]').fill('Browser fixture');
  const triggers = form.getByRole('button').and(form.locator('[aria-haspopup="dialog"]'));
  for (let i = 0; i < skills.length; i++) {
    await triggers.nth(i).click();
    const picker = page.getByRole('dialog');
    await picker.getByRole('searchbox').fill('unmatched fixture');
    await picker.getByRole('status').waitFor();
    await picker.getByRole('searchbox').fill(skills[i].slice(0, 3).toLowerCase());
    await picker.getByRole('button', { name: skills[i] + ' · v1', exact: true }).click();
  }
  for (const [i,slug] of ['grammar','reading','listening','writing','speaking'].entries()) {
    assert.equal(await form.locator('tbody tr').nth(i).getByRole('link').getAttribute('href'), '/admin/tests/'+slug+'/test'+i+'/edit');
  }
  await form.locator('tbody tr').first().getByRole('button').last().click();
  await form.getByRole('button', { name: /Save draft|Lưu nháp/ }).click();
  await page.waitForSelector('form:has(table)', { state: 'detached' });
  assert.deepEqual(saved.order, [skills[1], skills[0], ...skills.slice(2)]);
  assert.equal(saved.components.length, 5);
  await page.goto(new URL('/admin/tests/grammar/test0/edit?fullTest=set1',url).href);
  const navigation = page.getByRole('navigation',{name:'Full fixture'});
  await navigation.getByRole('button').nth(1).click();
  assert.equal(new URL(page.url()).pathname,'/admin/tests/reading/test1/edit');
  console.log('Admin Full Test create, reorder and save passed at three viewport sizes (mock API).');
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
