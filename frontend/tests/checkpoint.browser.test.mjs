import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:4217';
let server,browser;
before(async()=>{
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4217','--strictPort'],{stdio:'ignore',windowsHide:true,env:{...process.env,VITE_API_BASE_URL:origin+'/api/v1'}});
 let ready=false;
 for(let i=0;i<300&&!ready;i++){try{ready=(await fetch(origin)).ok;}catch{}
   if(!ready)await new Promise(r=>setTimeout(r,200));}
 assert.ok(ready);
 browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
});
after(async()=>{await browser?.close();server?.kill();});
for(const width of [1280,390])test('weekly checkpoint on existing practice page at '+width,async()=>{
 const page=await browser.newPage({viewport:{width,height:900}});
 const id='b61a26e0-102b-4752-a376-7ccc746b0402', testId='73b80a36-ec83-48aa-afcc-6eaa264e7515',itemId='966325b0-995c-4176-83d2-0188bcaf3384';
 await page.addInitScript(()=>localStorage.setItem('aptimate-language','vi'));
 let opened;
 await page.route('**/api/v1/**',async route=>{
   const path=new URL(route.request().url()).pathname.replace('/api/v1','');
   let json={items:[],data:[],count:0,unreadCount:0};
   if(path==='/auth/me'||path==='/profile/me')json={id:'student',role:'STUDENT',firstName:'Lan',lastName:'Test'};
   if(path==='/me/personalization/overview') json={goal:null,progress:null,profile:{bySkill:[],placement:{complete:true}},today:'2026-12-07',
     plan:{id:'week',weekIndex:1,startsOn:'2026-12-01',source:'RULE',items:[{id:itemId,activityType:'TEST',reason:'CHECKPOINT',component:'READING',testId,
       title:'Checkpoint paper',partNumber:1,purpose:'PRACTICE',scheduledOn:'2026-12-07',targetCount:1,doneCount:0,available:true,checkpointOpen:true}]},
     comment:{status:'READY',comment:null},recentReports:[],needsSync:false};
   if(path.includes('dashboard'))json={totalTests:0,skillCounts:{},partCounts:{},scoreOverTime:[],skillDistribution:[]};
   if(path.includes('practice-attempts')){
     if(route.request().method()==='POST') opened=route.request().postDataJSON();
     const question={key:'p1:q1',position:1,options:[{id:'a',text:'correct'},{id:'b',text:'wrong'}]};
     json={attemptId:id,testId,checkpoint:true,component:'READING',purpose:'PRACTICE',scope:'PART',partNumber:1,status:'IN_PROGRESS',
       startedAt:new Date(Date.now()-60000).toISOString(),canAnswer:true,answers:{},progress:{},paper:{component:'READING',mode:'part1',title:'Checkpoint paper',
         parts:{1:{passage:'Choose [1] for this question.',questions:[question]}},items:[{key:'p1:q1',kind:'CHOICE',partNumber:1,optionIds:['a','b']}]}};
   }
   return route.fulfill({json});
 });
 try{
   await page.goto(origin+'/profile/dashboard');
   await page.getByText('Kiểm tra tuần',{exact:true}).first().waitFor();
   await page.getByRole('button',{name:/Checkpoint paper/}).first().click();
   await page.getByText('Thời gian đã làm',{exact:true}).waitFor();
   assert.equal(opened.checkpointItemId,itemId);assert.equal(opened.mode,'part1');
   assert.match(page.url(),/reading\/test\/part1/);
   assert.equal(await page.getByRole('button',{name:/xem đáp án|show answer|chatbot/i}).count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await page.close();}
});
