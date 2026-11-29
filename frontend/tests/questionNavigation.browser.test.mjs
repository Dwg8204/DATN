import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('exam and practice navigate across Grammar pages and Listening recordings, including repeat clicks', async () => {
  const fixture = `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { MemoryRouter } from 'react-router-dom';
    import './src/i18n/index.js';
    import Part1GrammarPage from './src/features/grammar_vocab/pages/Part1GrammarPage.jsx';
    import Part4ListeningPage from './src/features/module-listening/pages/Part4ListeningPage.jsx';
    import { TestAttemptContext } from './src/features/test-attempts/context/testAttemptContextStore.js';
    const questions = Array.from({length: 6}, (_, i) => ({
      key: 'q:' + (i + 1), text: 'Question ' + (i + 1), options: [{id: 'a', text: 'A'}]
    }));
    const recordings = [0, 2, 4].map(start => ({id: 'r' + start, context: 'Listen.',
      subQuestions: questions.slice(start, start + 2)}));
    const params = new URLSearchParams(location.search);
    const Page = params.get('skill') === 'listening' ? Part4ListeningPage : Part1GrammarPage;
    const attempt = { attemptId: 'test', attempt: {canAnswer: true}, answers: {}, saveStatus: 'saved',
      paper: {parts: {1: {questions}, 4: {recordings}}}, isPractice: params.get('mode') === 'practice' };
    createRoot(document.querySelector('main')).render(<MemoryRouter><TestAttemptContext.Provider value={attempt}>
      <Page />
    </TestAttemptContext.Provider></MemoryRouter>);
  `;
  const { outputFiles } = await build({ stdin: { contents: fixture, loader: 'jsx',
    resolveDir: fileURLToPath(new URL('..', import.meta.url)) }, bundle: true, write: false,
    outfile: 'fixture.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' } });
  const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' && { channel: 'msedge' }) });
  try {
    for (const skill of ['grammar', 'listening']) {
      for (const mode of ['exam', 'practice']) {
      const page = await browser.newPage({viewport: {width: 820, height: 540}});
      await page.route('http://fixture.test/**', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
      await page.goto('http://fixture.test/?skill=' + skill + '&mode=' + mode);
      await page.addStyleTag({ content: outputFiles.find(f => f.path.endsWith('.css')).text });
      await page.addStyleTag({ content: '[data-attempt-question]{min-height:380px}' });
      await page.addScriptTag({ content: outputFiles.find(f => f.path.endsWith('.js')).text });
      for (const number of [5, 5, 6, 2]) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByRole('button', { name: String(number), exact: true }).click();
        const target = page.locator('[data-attempt-question="q:' + number + '"]');
        await target.waitFor();
        const box = await target.boundingBox();
        assert.ok(box.y >= 0 && box.y < 270, skill + ' ' + mode + ' question ' + number + ' should be in view');
      }
      await page.close();
      }
    }
  } finally { await browser.close(); }
});
