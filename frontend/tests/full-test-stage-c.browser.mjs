import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
const directory=process.env.FULL_TEST_SHOTS || join(tmpdir(),'aptimate-stage-c-shots');
await mkdir(directory,{recursive:true});
const server=await preview({preview:{port:0,host:'127.0.0.1'}});
const origin='http://127.0.0.1:'+server.httpServer.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath()});
const order=['GRAMMAR_VOCAB','READING','LISTENING','WRITING','SPEAKING'];
const parts=order.map((component,i)=>({component,title:'Practice paper '+(i+1),snapshotId:'s'+i,testId:'t'+i,version:1,durationMinutes:[25,35,40,50,12][i]}));
const id='10000000-0000-4000-8000-000000000001',date='2026-12-01T09:00:00Z';
const row={id:'set',title:'Aptis General Mock 01',purpose:'EXAM',version:2,status:'PUBLISHED',part_contents:{components:parts,order},created_at:date};
const summary={started:4,completed:3,latest:'B2',published:3,abandoned:1,waiting:0,distribution:{B2:3},trend:[{date:'2026-12-01',fullTest:4}]};
const metric={value:3,previousValue:2,changePercent:50,changeLabel:'+50%',trend:[]};
try {
for(const width of [1280,768,390])for(const lang of ['vi','en']){
 const context=await browser.newContext({viewport:{width,height:900}});
 await context.addInitScript(([l,w])=>{localStorage.setItem('aptimate-language',l);localStorage.setItem('aptimate-theme',w===390?'dark':'light')},[lang,width]);
 const page=await context.newPage();page.setDefaultTimeout(15000);let admin=false;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/v1/**',async route=>{
 const path=new URL(route.request().url()).pathname;let json={};
 if(path.endsWith('/me'))json={id:'fixture',role:admin?'ADMIN':'STUDENT',firstName:'Nguyễn Hoàng',lastName:'Alexanderson',status:'ACTIVE'};
 else if(path.endsWith('/admin/dashboard'))json={period:{start:date,end:'2026-12-10T00:00:00Z'},generatedAt:date,metrics:{activeLearners:metric,newUsers:metric},series:{testsCreated:[],testActivity:[]},fullTests:summary};
 else if(path.endsWith('/dashboard'))json={totalTests:3,skillCounts:{},partCounts:{},scoreOverTime:[],skillDistribution:[],fullTests:summary};
 else if(path.endsWith('/history'))json={skillTotal:5,data:[{attemptId:id,component:'FULL_TEST',title:row.title,source:'PRESET',purpose:'EXAM',status:'SUBMITTED',scope:'FULL_SKILL',startedAt:date,submittedAt:date,estimatedCefr:'B2',children:parts.map(p=>({...p,status:'SUBMITTED',score:35,cefr:'B2'}))}],pagination:{totalItems:1}};
 else if(path.endsWith('/admin/full-tests'))json={tests:[row],total:1};
 else if(path.includes('/admin/full-tests/set'))json=row;
 else if(path.endsWith('/candidates'))json=parts;
 else if(path.endsWith('/result'))json={component:'FULL_TEST',gradingStatus:'COMPLETED',purpose:'EXAM',progress:{set:{testId:'set'},title:row.title,order,components:Object.fromEntries(parts.map(p=>[p.component,p]))},result:{status:'COMPLETE',overallCefr:'B2',levelAverage:3.75,core:{score:39},total:{shown:true,score:153},reasons:[],components:parts.map((p,i)=>({...p,attemptId:'child'+i,gradingStatus:'COMPLETED',scaleScore:38,cefr:'B2',startedAt:date,submittedAt:'2026-12-01T09:15:00Z'}))}};
 else if(path.endsWith('/sessions/'+id))json={sessionId:id,purpose:'PRACTICE',status:'IN_PROGRESS',revision:1,serverTime:date,children:[],progress:{source:'PRESET',set:{testId:'set'},title:row.title,order,currentIndex:0,components:Object.fromEntries(parts.map(p=>[p.component,p]))}};
 await route.fulfill({json});
 });
 async function shot(name){await page.screenshot({path:join(directory,width+'-'+lang+'-'+name+'.png')});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+width)}
 async function open(path,selector,name){await page.goto(origin+path,{waitUntil:'domcontentloaded'});await page.locator(selector).first().waitFor();await shot(name)}
 await open('/full-test/session/'+id,'ol button','session');await open('/full-test/result/'+id,'[role=table] a','result');
 await open('/profile/history?skill=fullTest','tbody details','history');await page.locator('tbody summary').first().click();await shot('history-expanded');
 await open('/profile/dashboard?skill=fullTest','[aria-pressed="true"]','dashboard');
 if(width===390){const trigger=page.locator('[aria-controls="mobile-skill-sheet"]');await trigger.click();await page.locator('#mobile-skill-sheet').waitFor();await shot('skill-sheet');await page.keyboard.press('Escape');assert.ok(await trigger.evaluate(el=>el===document.activeElement));}
 if(width===1280){await page.setViewportSize({width:Math.floor(1280/1.5),height:600});await shot('dashboard-150pct-equivalent');await page.setViewportSize({width,height:900});}
 admin=true;await open('/admin/tests?skill=Full+Test&purpose=EXAM','button[title], tbody tr','admin-list');await page.getByRole('button',{name:/Add new|Thêm mới/i}).click();await page.locator('form:has(table)').waitFor();await shot('admin-editor');
 await open('/admin/dashboard','.recharts-wrapper','admin-dashboard');
 assert.deepEqual(errors,[]);console.log(width,lang,'profile, session, results and admin passed');await context.close();
}
}finally{await browser.close();await new Promise(resolve=>server.httpServer.close(resolve))}
