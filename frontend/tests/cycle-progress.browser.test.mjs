import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:4229';
let server,browser;
before(async()=>{
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4229','--strictPort'],{stdio:'ignore',windowsHide:true,env:{...process.env,VITE_API_BASE_URL:origin+'/api/v1'}});
 let ready=false;
 for(let i=0;i<300&&!ready;i++){try{ready=(await fetch(origin)).ok;}catch{}
   if(!ready)await new Promise(r=>setTimeout(r,200));}
 assert.ok(ready);
 browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
});
after(async()=>{await browser?.close();server?.kill();});
for(const theme of ['light','dark'])for(const width of [1440,390])test('dashboard và báo cáo tuần v9 ở '+width+' '+theme,async()=>{
 const page=await browser.newPage({viewport:{width,height:900}});
 const measurement={week:2,skills:[
   {component:'READING',score50:38,cefr:'B2',status:'FULL',deltaPrev:1,trendPrev:'GIỮ',deltaBaseline:7,trendBaseline:'TĂNG'},
   {component:'WRITING',score50:null,cefr:null,status:'PARTIAL'}],
   parts:[{component:'READING',part:4,ratio:0.6,margin:0.12}]};
 const cycle={version:'cycle-progress-v1',week:3,checkpoint:'2026-12-13',decision:{
   focusSkills:[{component:'READING',reason:'BELOW_TARGET',gap:3},{component:'WRITING',reason:'Cần thêm dữ liệu đầu vào.'}],
   focusParts:[{component:'WRITING',part:3,mode:'STANDARD',reason:'FIRST_FOCUS'}]},
   target:'B2',status:'INSUFFICIENT_DATA',thresholds:{READING:38},history:[measurement],measurement,
   fullTests:[{id:'exam',status:'COMPLETE',submittedAt:'2026-12-05T08:00:00Z',
     components:[{component:'READING',scaleScore:42,cefr:'B2',measurement:{delta:4,trend:'GIỮ'},baseline:{delta:11,trend:'TĂNG'}}]}]};
 await page.addInitScript(theme=>{localStorage.setItem('aptimate-language','vi');localStorage.setItem('aptimate-theme',theme);},theme);
 await page.route('**/api/v1/**',route=>{
   const path=new URL(route.request().url()).pathname.replace('/api/v1','');
   let json={items:[],data:[],count:0,unreadCount:0};
   if(path==='/auth/me'||path==='/profile/me')json={id:'student',role:'STUDENT',firstName:'Lan',lastName:'Test'};
   if(path.includes('dashboard'))json={totalTests:0,skillCounts:{},partCounts:{},scoreOverTime:[],skillDistribution:[]};
   if(path==='/me/personalization/overview')json={cycle,plan:null,goal:null,progress:null,profile:{bySkill:[],placement:{complete:true}},recentReports:['older','week'].map((id,i)=>({id,kind:'WEEKLY',weekIndex:i+1,coversFrom:'2026-11-30',coversTo:'2026-12-06'})),needsSync:false};
   if(path.includes('reports/') && !path.includes('overview'))json={id:'week',kind:'WEEKLY',weekIndex:2,cycle,source:'RULE',
     snapshot:{period:{completed:3,activeDays:2,vocabReviewed:0,planDoneRatio:.5},band:{target:'B2'}},status:'FALLBACK'};
   return route.fulfill({json});
 });
 try {
   await page.goto(origin+'/profile/dashboard');
   await page.getByRole('heading',{name:'Chu kỳ tuần này'}).waitFor();
   // Mã lý do được dịch; bản ghi cũ lưu câu sẵn thì hiện nguyên văn.
   await page.getByText('Còn thiếu 3 điểm để đạt B2.',{exact:false}).waitFor();
   await page.getByText('Part được ưu tiên lần đầu.',{exact:false}).waitFor();
   await page.getByText('Cần thêm dữ liệu đầu vào.',{exact:false}).waitFor();
   assert.equal(await page.getByRole('heading',{name:'Tiến bộ',exact:true}).count(),0);
   assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   for (const id of ['older','week']) {
     const tile=page.locator('li a[href=' + JSON.stringify('/profile/reports/'+id) + ']');
     await tile.click({position:{x:4,y:8}});
     await page.waitForURL('**/profile/reports/'+id);
     if(id==='older') await page.goBack();
   }
   await page.getByRole('heading',{name:'Tiến bộ kỹ năng'}).waitFor();
   await page.getByRole('link',{name:/Full Test/}).waitFor();
   await page.getByText('60%',{exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await page.close();}
});
