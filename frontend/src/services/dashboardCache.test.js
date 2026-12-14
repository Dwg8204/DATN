import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardCache, dashboardWrite } from './dashboardCache.js';

test('dashboard cache scopes visits by account, filter and invalidates after writes', async () => {
  const key = ['a', 'statistics', 'reading'];
  let calls = 0;
  const visit = () => dashboardCache.fetchQuery({ queryKey: key, queryFn: async () => ++calls });
  try {
    assert.deepEqual(await Promise.all([visit(), visit()]), [1, 1]);
    assert.equal(dashboardCache.getQueryData(['b', 'statistics', 'reading']), undefined);
    assert.equal(dashboardCache.getQueryData(['a', 'statistics', 'writing']), undefined);
    dashboardWrite({ method: 'get', url: '/me/personalization/overview' });
    assert.equal(dashboardCache.getQueryData(key), 1);
    dashboardWrite({ method: 'post', url: '/test-attempts/1/submit' });
    assert.equal(dashboardCache.getQueryData(key), undefined);
    await visit();
    dashboardWrite({ method: 'post', url: '/me/learning-goal/replace' });
    assert.equal(dashboardCache.getQueryData(key), undefined);
  } finally { dashboardCache.clear(); }
});
