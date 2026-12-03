import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';

test('email verification, social completion and passwordless account UI in EN/VI',async()=>{
  const bundle=await build({stdin:{resolveDir:fileURLToPath(new URL('..',import.meta.url)),loader:'jsx',contents:`
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {MemoryRouter,Routes,Route,useLocation} from 'react-router-dom';
    import i18n from './src/i18n/index.js';
    import Signup from './src/features/auth/pages/SignupPage.jsx';
    import {VerifyEmailPage,ConnectionsPage} from './src/features/auth/pages/IdentityPages.jsx';
    i18n.changeLanguage(window.testLang);
    function App(){window.path=useLocation().pathname;return <Routes><Route path="/signup" element={<Signup/>}/><Route path="/auth/verify-email" element={<VerifyEmailPage/>}/><Route path="/account/connections" element={<ConnectionsPage/>}/><Route path="/" element={<div>HOME</div>}/></Routes>}
    createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[window.initialPath]}><App/></MemoryRouter>);`},
    plugins:[{name:'contexts',setup(b){
      b.onLoad({filter:/[\\/]context[\\/]AuthContext.jsx$/},()=>({contents:'export const useAuth=()=>({login:value=>{window.loggedIn=value},logout:async()=>{}});',loader:'js'}));
      b.onLoad({filter:/[\\/]context[\\/]ToastContext.jsx$/},()=>({contents:'export const useToast=()=>({showError:value=>{window.toastError=value},showSuccess:()=>{},dismissToast:()=>{}});',loader:'js'}));
    }}],bundle:true,write:false,outfile:'auth.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{"VITE_API_BASE_URL":"/api/v1"}'}});
  const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
  try{
    for(const lang of ['en','vi']){
      const page=await browser.newPage({viewport:{width:lang==='en'?1280:390,height:900}});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));let verified=false;
      await page.route('**/*',async route=>{
        const path=new URL(route.request().url()).pathname;
        if(path==='/api/v1/auth/providers')return route.fulfill({json:{google:true,facebook:true}});
        if(path==='/api/v1/auth/register')return route.fulfill({json:{verificationRequired:true}});
        if(path==='/api/v1/auth/registration')return route.fulfill({json:{email:'test@example.com',firstName:'Test',lastName:'User',social:false,codeSent:true}});
        if(path==='/api/v1/auth/registration/verify'){
          if(route.request().postDataJSON().otp!=='123456')return route.fulfill({status:400,json:{error:{code:'OTP_INVALID_OR_EXPIRED'}}});
          verified=true;return route.fulfill({json:{profile:{id:'u',role:'STUDENT'},expiresIn:900}});
        }
        if(path==='/api/v1/auth/identities')return route.fulfill({json:{hasPassword:false,identities:[{provider:'google'}]}});
        return route.fulfill({contentType:'text/html',body:'<html><body><div id="root"></div></body></html>'});
      });
      await page.goto('http://auth-ui.test/');
      await page.evaluate(({lang})=>{window.testLang=lang;window.initialPath='/signup';},{lang});
      for(const f of bundle.outputFiles)if(f.path.endsWith('.css'))await page.addStyleTag({content:f.text});
      await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
      await page.locator('#signup-first-name').fill('Test');await page.locator('#signup-last-name').fill('User');
      await page.locator('input[type=email]').fill('test@example.com');
      const passwords=page.locator('input[type=password]');await passwords.nth(0).fill('ValidPassword1!');await passwords.nth(1).fill('ValidPassword1!');
      await page.locator('button[type=submit]').click();await page.waitForFunction(()=>window.path==='/auth/verify-email');
      assert.equal(await page.evaluate(()=>window.loggedIn),undefined,'Must not log in before OTP');
      const otp=page.locator('input[autocomplete=one-time-code]');await otp.fill('000000');await page.locator('form button').click();
      await page.getByRole('alert').waitFor();assert.equal(verified,false);
      await otp.fill('123456');await page.locator('form button').click();await page.getByText('HOME',{exact:true}).waitFor();
      assert.equal(verified,true);assert.equal(await page.evaluate(()=>window.loggedIn.profile.id),'u');
      assert.deepEqual(errors,[]);
      await page.close();
    }
    const page=await browser.newPage();
    await page.route('**/*',route=>{const path=new URL(route.request().url()).pathname;
      if(path.endsWith('/identities'))return route.fulfill({json:{hasPassword:false,identities:[{provider:'google'}]}});
      if(path.endsWith('/providers'))return route.fulfill({json:{google:true,facebook:true}});
      return route.fulfill({contentType:'text/html',body:'<div id="root"></div>'});});
    await page.goto('http://auth-ui.test/');await page.evaluate(()=>{window.initialPath='/account/connections';window.testLang='en';});
    await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
    await page.getByRole('link',{name:'Set password',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Unlink',exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Link',exact:true}).isDisabled(),true);
    await page.close();
  }finally{await browser.close();}
});
