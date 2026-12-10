import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:4231';
let server,browser;
before(async()=>{
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4231','--strictPort'],{stdio:'ignore',windowsHide:true,env:{...process.env,VITE_API_BASE_URL:origin+'/api/v1'}});
 let ready=false;
 for(let i=0;i<300&&!ready;i++){try{ready=(await fetch(origin)).ok;}catch{}
   if(!ready)await new Promise(r=>setTimeout(r,200));}
 assert.ok(ready);
 browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
});
after(async()=>{await browser?.close();server?.kill();});

// Gồm cả hai phía của từng mốc responsive và các mức zoom thường gặp của màn 1920px.
const widths=[901,960,1024,1120,1121,1280,1320,1321,1366,1440,1441,1490,1536,1600,1680,1681,1693,1707,1745,1800,1854,1920,2560];
for(const language of ['en','vi'])for(const signedIn of [true,false])
test(`menu header nằm trên một dòng: ${language}, ${signedIn?'đã đăng nhập':'khách'}`,async()=>{
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 await page.addInitScript(value=>localStorage.setItem('aptimate-language',value),language);
 await page.route('**/api/v1/**',route=>{
   const path=new URL(route.request().url()).pathname.replace('/api/v1','');
   if(path==='/auth/me'||path==='/profile/me'||path==='/auth/refresh')return signedIn
     ?route.fulfill({json:{id:'admin',role:'ADMIN',firstName:'System',lastName:'Administrator Account'}})
     :route.fulfill({status:401,json:{message:'Unauthorized'}});
   return route.fulfill({json:{items:[],data:[],count:0,unreadCount:0}});
 });
 try {
   await page.goto(origin+'/');
   await page.locator(signedIn?'header [class*=userName]':'header [class*=signInBtn]').waitFor({state:'attached'});
   await page.evaluate(()=>document.fonts.ready);
   const failures=[];
   for(const width of widths){
     await page.setViewportSize({width,height:800});
     const layout=await page.evaluate(()=>{
       const box=s=>document.querySelector('header '+s).getBoundingClientRect();
       const items=[...document.querySelectorAll('header nav:first-of-type > div')].map(e=>e.getBoundingClientRect());
       return {rows:new Set(items.map(i=>Math.round(i.top))).size,left:items[0].left-box('[class*=logoWrap]').right,
         right:box('[class*=headerActions]').left-items.at(-1).right,
         font:getComputedStyle(document.querySelector('header [class*=navLabel]')).fontSize,
         nav:Math.round(box('nav').width),page:document.documentElement.scrollWidth-innerWidth};
     });
     if(process.env.DEBUG_HEADER)console.log(width,JSON.stringify(layout));
     if(layout.rows!==1||layout.left<0||layout.right<0||layout.page>0)failures.push({width,...layout});
   }
   assert.deepEqual(failures,[]);
 }finally{await page.close();}
});
