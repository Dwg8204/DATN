import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4192';
let server, browser;
before(async () => {
  server = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--host',
      '127.0.0.1',
      '--port',
      '4192',
      '--strictPort',
    ],
    { stdio: 'ignore' },
  );
  let ready = false;
  for (let i = 0; i < 600; i++) {
    try {
      ready = (await fetch(origin)).ok;
    } catch {}
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Vite did not start');
  browser = await chromium.launch({
    headless: true,
    ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
  });
});
after(async () => {
  await browser?.close();
  server?.kill();
});

test(
  'assessment card, target suggestion, preserved manual choice, mobile and completed history',
  { timeout: 120000 },
  async () => {
    let complete = false;
    let savedGoal = null;
    const context = await browser.newContext({
      viewport: { width: 390, height: 900 },
    });
    await context.addInitScript(() =>
      localStorage.setItem('aptimate-language', 'en'),
    );
    const errors = [];
    await context.route('**/*', (route) =>
      route.request().url().startsWith(origin) ||
      route.request().url().includes('/api/v1/')
        ? route.continue()
        : route.abort(),
    );
    const handleApi = async (route, forcedPath) => {
      const path = forcedPath ?? new URL(route.request().url()).pathname.replace(
        '/api/v1',
        '',
      );
      const respond = (json) =>
        route.fulfill({
          json,
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-credentials': 'true',
            'access-control-allow-methods':'GET,PUT,POST,DELETE,OPTIONS',
            'access-control-allow-headers':'content-type',
          },
        });
      if (path === '/auth/login') return respond({profile:{id:'student',role:'STUDENT',firstName:'Test'}});
      if (path === '/auth/me' || path === '/profile/me')
        return respond({
          id: 'student',
          role: 'STUDENT',
          firstName: 'Test',
          lastName: 'Learner',
          email: 'test@example.invalid',
        });
      if(path==='/me/personalization/overview'){
          const mock={request:()=>route.request(),fulfill:({json})=>json};
          const [goal,schedule,profile,comment,reports]=await Promise.all(['/me/learning-goal','/me/study-plan/current','/me/ability-profile','/me/insights/comment','/me/reports'].map(path=>handleApi(mock,path)));
          return respond({goal:goal.goal,progress:goal.snapshot,profile,plan:schedule.plan,today:schedule.today,comment,recentReports:reports.items??[],needsSync:false});
        }
        if (path === '/me/ability-profile')
        return respond({
          bySkill: [
            'GRAMMAR_VOCAB',
            'READING',
            'LISTENING',
            'WRITING',
            'SPEAKING',
          ].map((skill) => ({
            skill,
            scoreOutOf50: skill === 'GRAMMAR_VOCAB' ? 0 : null,
            assessmentComplete: complete || skill === 'GRAMMAR_VOCAB',
            status: complete ? 'ESTIMATE' : 'NONE',
            band: complete ? 'B1' : null,
          })),
          overall: { band: 'A2' },
          suggestedTargetCefr: 'B1',
          placement: {
            required: ['GRAMMAR_VOCAB', 'READING', 'LISTENING'],
            missing: complete ? [] : ['GRAMMAR_VOCAB', 'READING', 'LISTENING'],
            complete,
            tests: [
              {
                skill: 'READING',
                testId: 'reading-placement',
                purpose: 'EXAM',
                title: 'Music',
              },
            ],
          },
        });
      if (path === '/me/learning-goal') {
        if (route.request().method() === 'POST') savedGoal = {id:'goal-1',...route.request().postDataJSON()};
        if (route.request().method() === 'DELETE') savedGoal=null;
        return respond({ goal: savedGoal });
      }
      if (path === '/me/learning-preferences')
        return respond({ reminderEnabled: false, reminderTime: '19:00' });
      if (path === '/me/study-plan/current')
        return respond({ plan: null, items: [] });
      if (path.includes('dashboard'))
        return respond({
          totalTests: 0,
          skillCounts: {},
          partCounts: {},
          scoreOverTime: [],
          skillDistribution: [],
        });
      if (path === '/chatbot/status')
        return respond({ data: { enabled: false } });
      if (path === '/me/insights/comment')
        return respond({ status: 'EMPTY', comment: null });
      return respond({
        data: [],
        items: [],
        count: 0,
        unreadCount: 0,
        pagination: { totalItems: 0 },
      });
    };
    await context.route('**/api/v1/**', route=>handleApi(route));
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(60000);
    try {
      await page.clock.setFixedTime(new Date(2026,11,10,22));
      await page.goto(origin, { waitUntil:'domcontentloaded' });
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button',{name:'Maybe later'}).click();
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForLoadState('networkidle');
      assert.equal(await dialog.count(),0);
      await page.clock.setFixedTime(new Date(2026,11,11,0,1));
      await page.reload({waitUntil:'domcontentloaded'});
      await dialog.getByRole('button',{name:'Set my goal'}).click();
      await dialog.getByLabel('Target band').selectOption('B2');
      await dialog.locator('button[type="submit"]').click();
      await page.waitForURL('**/profile/dashboard');
      await dialog.getByRole('button',{name:'Choose an assessment'}).click();
      assert.equal(await dialog.getByRole('button',{name:'Assess',exact:true}).count(),5);
      await dialog.getByRole('listitem').filter({hasText:'Reading'}).getByRole('button').click();
      await page.waitForURL('**/reading/introduction?testId=reading-placement&mode=full');
      assert.equal(savedGoal.targetCefr,'B2');
      await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
      await page.locator('input[type=email]').fill('test@example.invalid');
      await page.locator('input[type=password]').fill('Offline-test1!');
      await page.locator('button[type=submit]').click();
      await dialog.getByRole('button',{name:'Choose an assessment'}).waitFor();
      await dialog.getByRole('button',{name:'Maybe later'}).click();
      await page.goto(origin+'/profile',{waitUntil:'domcontentloaded'});
      await page.getByRole('button',{name:'Cancel goal',exact:true}).click();
      await page.getByRole('button',{name:'Confirm',exact:true}).click();
      await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Cancel goal'));
      assert.equal(savedGoal,null);
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await dialog.getByRole('button',{name:'Set my goal'}).waitFor();
      await page.goto(origin + '/profile/dashboard', {
        waitUntil: 'domcontentloaded',
      });
      const card = page.getByRole('heading', {
        name: 'Ability assessment',
      });
      await card.waitFor();
      assert.equal(await card.locator('..').getByRole('listitem').count(), 5);
      await card.locator('..').getByText('0/50', {exact:true}).waitFor();
      assert.equal(await card.locator('..').getByRole('listitem').filter({hasText:'Grammar'}).getByRole('button').count(),0);
      await page.goto(origin + '/profile', { waitUntil: 'domcontentloaded' });
      await page.getByLabel('Target band').waitFor();
      await page.waitForFunction(
        () => document.querySelector('select')?.value === 'B1',
      );
      assert.equal(await page.getByLabel('Target band').inputValue(), 'B1');
      await page.getByLabel('Target band').selectOption('C');
      assert.equal(await page.getByLabel('Target band').inputValue(), 'C');
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.goto(origin + '/profile/dashboard', {
        waitUntil: 'domcontentloaded',
      });
      await card.locator('..').getByRole('listitem').filter({hasText:'Reading'}).getByRole('button', { name: 'Assess', exact:true }).click();
      await page.waitForURL(
        '**/reading/introduction?testId=reading-placement&mode=full',
      );
      complete = true;
      await page.goto(origin + '/profile', { waitUntil: 'domcontentloaded' });
      await page.getByLabel('Target band').waitFor();
      await page.goto(origin + '/profile/dashboard', {
        waitUntil: 'domcontentloaded',
      });
      await page
        .getByRole('heading', { name: 'Ability assessment' })
        .waitFor();
      await card.locator('..').getByText('B1', {exact:true}).first().waitFor();
      assert.equal(await card.locator('..').getByRole('button').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  },
);

test(
  'admin placement toggle persists on desktop/mobile; Part builders cannot enable it',
  { timeout: 120000 },
  async () => {
    let enabled = false,
      version = 1,
      writes = 0;
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.addInitScript(() =>
      localStorage.setItem('aptimate-language', 'en'),
    );
    await context.route('**/*', (route) =>
      route.request().url().startsWith(origin) ||
      route.request().url().includes('/api/v1/')
        ? route.continue()
        : route.abort(),
    );
    await context.route('**/api/v1/**', (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname.replace('/api/v1', '');
      let json = {
        data: [],
        items: [],
        tests: [],
        total: 0,
        pagination: { totalItems: 0 },
      };
      if (path === '/auth/me' || path === '/profile/me')
        json = {
          id: 'admin',
          role: 'ADMIN',
          firstName: 'Test',
          lastName: 'Admin',
        };
      if (path === '/admin/placement-tests')
        json = { tests: [], missing: enabled ? [] : ['READING'] };
      if (path === '/reading-tests')
        json = {
          tests: [
            {
              id: 'reading-placement',
              name: 'Music',
              title: 'Music',
              dateAdded: '2026-10-22',
              mode: 'full',
              purpose: 'EXAM',
              component: 'Reading',
              status: 'PUBLISHED',
              version,
              isPlacement: enabled,
            },
          ],
          total: 1,
        };
      if (
        path === '/admin/tests/reading-placement/placement' &&
        req.method() === 'PUT'
      ) {
        assert.equal(req.postDataJSON().version, version);
        enabled = req.postDataJSON().isPlacement;
        version++;
        writes++;
        json = { id: 'reading-placement', version, isPlacement: enabled };
      }
      return route.fulfill({
        json,
        headers: {
          'access-control-allow-origin': origin,
          'access-control-allow-credentials': 'true',
            'access-control-allow-methods':'GET,PUT,POST,OPTIONS',
            'access-control-allow-headers':'content-type',
        },
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(60000);
    try {
      await page.goto(origin + '/admin/tests', {
        waitUntil: 'domcontentloaded',
      });
      await page
        .getByText('No published placement assessment: Reading', {
          exact: true,
        })
        .waitFor();
      const toggle = () =>
        page
          .getByRole('switch', { name: 'Placement assessment' })
          .filter({ visible: true });
      await toggle().click();
      await page.waitForFunction(
        () => document.querySelector('input[role=switch]')?.checked,
      );
      assert.equal(writes, 1);
      await page.setViewportSize({ width: 390, height: 900 });
      await toggle().click();
      await page.waitForFunction(()=>!document.querySelector('input[role=switch]')?.checked);
      assert.equal(writes, 2);
      for (const skill of [
        'reading',
        'grammar',
        'listening',
        'writing',
        'speaking',
      ]) {
        await page.goto(
          origin + '/admin/tests/new/' + skill + '?purpose=PRACTICE&mode=part1',
          { waitUntil: 'domcontentloaded' },
        );
        await page
          .getByRole('switch', { name: 'Placement assessment' })
          .waitFor();
        assert.equal(
          await page
            .getByRole('switch', { name: 'Placement assessment' })
            .isDisabled(),
          true,
        );
      }
      assert.deepEqual(errors, []);
    } catch (error) {
      console.error(
        'UI state',
        page.url(),
        await page.locator('body').innerText(),
        errors,
      );
      throw error;
    } finally {
      await context.close();
    }
  },
);
