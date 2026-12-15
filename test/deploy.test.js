// deploy(): the exact mirror command for each client, without running it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deploy } from '../lib/build.js';

function fakeJob() {
  const calls = [];
  return { calls, log() {}, async exec(cmd, args) { calls.push([cmd, ...args]); } };
}
const site = (deploy) => ({ id: 's', name: 'S', path: '/tmp', deploy });

test('mc deploy mirrors the build with mc flags', async () => {
  const job = fakeJob();
  const r = await deploy(job, site({ type: 'mc', target: 'minio/mysite/public/' }), '/b');
  assert.deepEqual(job.calls, [['mc', '--no-color', '--quiet', 'mirror', '--overwrite', '/b/', 'minio/mysite/public/']]);
  assert.deepEqual(r, { uploaded: true, target: 'minio/mysite/public/' });
});

test('rc deploy mirrors the build with rc flags, --remove and --dry-run', async () => {
  const job = fakeJob();
  const r = await deploy(job, site({ type: 'rc', target: 'rustfs/mysite/public', removeExtraneous: true }), '/b', { dryRun: true });
  assert.deepEqual(job.calls, [['rc', 'mirror', '--overwrite', '--no-color', '--no-progress', '--remove', '--dry-run', '/b/', 'rustfs/mysite/public/']]);
  assert.equal(r.uploaded, false);
});

test('rc deploy can use a configured binary path, and requires a target', async () => {
  const job = fakeJob();
  await deploy(job, site({ type: 'rc', target: 'rustfs/site/public', rc: '/data/tools/bin/rc' }), '/b');
  assert.equal(job.calls[0][0], '/data/tools/bin/rc');
  await assert.rejects(deploy(fakeJob(), site({ type: 'rc' }), '/b'), /deploy\.target is required for rc deploys/);
});
