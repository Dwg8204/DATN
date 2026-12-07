const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { isDeepStrictEqual } = require('node:util');

function verifyChange(previous, current) {
  if (previous.release === current.release && !isDeepStrictEqual(previous, current)) {
    throw new Error('The frozen grading manifest changed. Assign a new release before merging.');
  }
}

if (require.main === module) {
  const base = process.env.BASE_SHA;
  if (!/^[0-9a-f]{40}$/i.test(base ?? '')) throw Error('Invalid base commit');
  const file = 'resources/productive-evidence/grading-v2.lock.json';
  const current = JSON.parse(readFileSync(file, 'utf8'));
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  if (git('ls-tree', '--name-only', base, '--', file)) {
    verifyChange(JSON.parse(git('show', base + ':backend/' + file)), current);
  }
}
module.exports = { verifyChange };
