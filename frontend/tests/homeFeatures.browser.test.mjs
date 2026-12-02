import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { HOME_FEATURES, REVIEW_IMAGES } from '../src/pages/homeFeatures.js';

test('homepage shows skill papers and an equal-sized, accessible review gallery', async () => {
  const bundle = await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:"import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import './src/i18n/index.js';import FeatureShowcase from './src/components/shared/FeatureShowcase/FeatureShowcase.jsx';createRoot(document.body.appendChild(document.createElement('main'))).render(<MemoryRouter><FeatureShowcase/></MemoryRouter>);"},jsx:'automatic',bundle:true,write:false,outfile:'test.js',define:{'process.env.NODE_ENV':'"production"'}});

  const browser = await chromium.launch(process.platform === 'win32' ? {channel:'msedge'} : {});
  try {
    const page = await browser.newPage();
    await page.route('https://**', route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="500" height="800"/>'}));
    await page.route('**/api/v1/**', route => route.fulfill({status:401,json:{}}));
    await page.route('http://home.test/**', route => route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
    await page.goto('http://home.test/');
    await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css')).text});
    await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
    await page.locator('#showcase').waitFor();
    const links = page.locator('#stage a');
    assert.equal(await links.count(),19);
    assert.deepEqual(await links.evaluateAll(elements => elements.map(el => el.pathname)), HOME_FEATURES.map(s => s.to));
    await page.locator('#next').click();
    assert.equal(await page.locator('#caption').innerText(), HOME_FEATURES[1].title);
    await page.waitForFunction(title => document.querySelector('#caption').textContent === title, HOME_FEATURES[2].title);
    for (const width of [1280,390]) {
      await page.setViewportSize({width,height:860});
      await page.waitForFunction(n => document.querySelectorAll('#wall .track').length===n,width===390?2:5);
      const photos = page.locator('#wall .shot img');
      assert.deepEqual(new Set(await photos.evaluateAll(imgs => imgs.map(i=>i.src))), new Set(REVIEW_IMAGES));
      assert.equal(await photos.evaluateAll(imgs => new Set(imgs.map(i=>i.offsetWidth+'x'+i.offsetHeight)).size),1);
      await page.locator('#wall .shot').first().evaluate(b=>b.click());
      assert.equal(await page.locator('#zoom img').getAttribute('src'),REVIEW_IMAGES[0]);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#zoom').evaluate(d=>d.open),false);
    }
  } finally { await browser.close(); }
});

