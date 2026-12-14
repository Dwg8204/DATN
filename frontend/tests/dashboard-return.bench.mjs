// From frontend: node tests/dashboard-return.bench.mjs [baseline-commit]
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:4261';
const ref = process.argv[2];
const original = ref && execFileSync('git', ['show', ref + ':frontend/src/features/profile/pages/DashboardPage.jsx'], {encoding:'utf8'});
process.env.VITE_API_BASE_URL = origin + '/api/v1';
const server = await createServer({
  server: {host:'127.0.0.1',port:4261,strictPort:true,open:false},
  plugins: original ? [{ name:'baseline-dashboard',enforce:'pre',
    load(id) { if (id.endsWith('/profile/pages/DashboardPage.jsx')) return original; }
  }] : [],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({headless:true, ...(process.platform==='win32'?{channel:'msedge'}:{})});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('aptimate-language','en'));
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url());
    if (url.origin!==origin) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path=url.pathname.slice(7);
    let json={items:[], data:[], count:0, unreadCount:0};
    if (['/auth/me','/profile/me'].includes(path)) json={id:'student',role:'STUDENT',firstName:'Test',lastName:'Learner'};
    if (path==='/me/personalization/overview') {
      await new Promise(resolve=>setTimeout(resolve,150));
      json={goal:null, progress:null,profile:{bySkill:[],placement:{complete:true}},plan:null,
        comment:{status:'READY',comment:{content:{summary:'Benchmark feedback',strengths:[],focus:[]}}},
        recentReports:[],needsSync:false};
    }
    if (path.includes('dashboard')) json={totalTests:0,skillCounts:{},partCounts:{},scoreOverTime:[],skillDistribution:[]};
    await route.fulfill({json});
  });
  await page.goto(origin+'/profile/dashboard',{waitUntil:'domcontentloaded'});
  const feedback = page.getByText('Benchmark feedback');
  await feedback.waitFor();
  const samples=[];
  for (let i=-1;i<10;i++) {
    await page.getByRole('link',{name:'Recent activity'}).click();
    await feedback.waitFor({state:'detached'});
    const elapsed=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const start=performance.now();
      const check=()=>{
        if(document.body.innerText.includes('Benchmark feedback')) resolve(performance.now()-start);
        else if(performance.now()-start>5000) reject(Error('No feedback on return'));
        else requestAnimationFrame(check);
      };
      history.back();
      requestAnimationFrame(check);
    }));
    if (i>=0) samples.push(elapsed);
    await page.waitForTimeout(250);
  }
  assert.deepEqual(errors,[]);
  samples.sort((a,b)=>a-b);
  console.log(ref || 'working tree', 'return ms, n=10, p50 / p95',samples[4].toFixed(1),samples[9].toFixed(1));
} finally {
  await browser?.close();
  await server.close();
}
