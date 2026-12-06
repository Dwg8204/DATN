import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
});
const id = '10000000-0000-4000-8000-000000000001';
const order = ['GRAMMAR_VOCAB', 'READING', 'LISTENING', 'WRITING', 'SPEAKING'];
try {
  for (const language of ['vi', 'en']) for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(lang => localStorage.setItem('aptimate-language', lang), language);
    let reads = 0;
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      let json = {};
      if (path.endsWith('/me')) json = { id: 'learner', role: 'STUDENT', status: 'ACTIVE' };
      if (path.endsWith('/' + id + '/result')) {
        const ready = ++reads > 1;
        json = {
          component: 'FULL_TEST',
          gradingStatus: ready ? 'COMPLETED' : 'PROCESSING',
          purpose: 'EXAM',
          progress: { set: { testId: 'set' }, title: 'Stage Five', order, components: {} },
          result: {
            status: ready ? 'COMPLETE' : 'WAITING_AI',
            overallCefr: ready ? 'B2' : null,
            core: { score: 39 },
            total: { shown: ready, score: 153 },
            reasons: [],
            components: order.map((component, i) => ({
              component,
              attemptId: 'child' + i,
              gradingStatus: ready ? 'COMPLETED' : 'QUEUED',
              scaleScore: ready ? (i === 1 ? 32.76 : 38) : null,
            })),
          },
        };
      }
      await route.fulfill({ json });
    });
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/full-test/result/' + id, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('heading', { name: 'Stage Five' }).waitFor();
    await page.getByText('153 / 200', { exact: true }).waitFor();
    await page.getByRole('heading', { name: language === 'vi' ? 'Chi tiết từng hợp phần' : 'Section breakdown' }).waitFor();
    assert.equal(await page.getByRole('table').getByRole('link').count(), 5);
    assert.ok((await page.getByRole('table').getByRole('link').first().getAttribute('href')).includes('attemptId='));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const decimal = page.getByText(new Intl.NumberFormat(language).format(32.76) + ' / 50', { exact: true });
    assert.equal(await decimal.count(), 2);
    for (const zoom of [1, 1.5, 2]) {
      await page.evaluate(value => { document.body.style.zoom = value; }, zoom);
      assert.ok(await decimal.evaluateAll(nodes => nodes.every(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return new Set(Array.from(range.getClientRects(), rect => rect.top)).size === 1 && node.scrollWidth <= node.clientWidth + 1;
      })));
    }
    await page.evaluate(() => { document.body.style.zoom = ''; });
    await page.screenshot({ path: join(tmpdir(), 'aptis-stage5-' + width + '.png') });
    await page.close();
  }
  console.log('Aggregate result polling, child links and responsive layout passed.');
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
