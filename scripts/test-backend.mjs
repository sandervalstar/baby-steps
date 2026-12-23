import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import PocketBase from 'pocketbase';

const directory = `.local/backend-test-${crypto.randomUUID()}`;
await mkdir(directory, { recursive: true });
const server = spawn('.local/pocketbase', ['serve', '--http=127.0.0.1:8091', `--dir=${directory}`, '--migrationsDir=backend/pb_migrations', '--hooksDir=backend/pb_hooks'], { stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
server.stdout.on('data', d => { logs += d; }); server.stderr.on('data', d => { logs += d; });
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch('http://127.0.0.1:8091/api/health'); if (r.ok) { ready = true; break; } }
    catch { /* The bounded readiness probe expects connection refusal during startup. */ }
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(ready, logs);
  const createUser = async name => {
    const pb = new PocketBase('http://127.0.0.1:8091');
    const email = `${name}@example.test`, password = crypto.randomUUID();
    await pb.collection('users').create({ name, email, password, passwordConfirm: password });
    await pb.collection('users').authWithPassword(email, password);
    return pb;
  };
  const [owner, caregiver, outsider] = await Promise.all(['owner', 'caregiver', 'outsider'].map(createUser));
  const baby = await owner.collection('babies').create({ name: 'Test baby', birthday: '2026-01-01 00:00:00.000Z', owner: owner.authStore.record.id });
  const secondBaby = await owner.collection('babies').create({ name: 'Second baby', birthday: '2026-01-02 00:00:00.000Z', owner: owner.authStore.record.id });
  const payload = { baby: baby.id, author: owner.authStore.record.id, kind: 'bottle', amountMl: 90, category: 'Breast milk', time: new Date(Date.now() - 3600000).toISOString() };
  const bottle = await owner.collection('entries').create(payload);
  assert.equal((await outsider.collection('babies').getFullList()).length, 0);
  assert.equal((await outsider.collection('entries').getFullList()).length, 0);
  await assert.rejects(outsider.collection('entries').getOne(bottle.id), e => e.status === 404);
  await assert.rejects(outsider.collection('entries').create({ ...payload, author: outsider.authStore.record.id }));
  await assert.rejects(owner.collection('entries').create({ ...payload, amountMl: 0 }));
  const clockSkewEntry = await owner.collection('entries').create({ ...payload, time: new Date(Date.now() + 60000).toISOString() });
  await owner.collection('entries').delete(clockSkewEntry.id);
  await assert.rejects(owner.collection('entries').create({ ...payload, time: new Date(Date.now() + 6 * 60000).toISOString() }));
  await assert.rejects(owner.collection('entries').create({ ...payload, time: '2099-01-01 00:00:00Z' }));
  await assert.rejects(owner.collection('babies').update(baby.id, { owner: outsider.authStore.record.id }));
  await assert.rejects(outsider.send('/api/babysteps/invite', { method: 'POST', body: { baby: baby.id } }), e => e.status === 403);
  const invitation = await owner.send('/api/babysteps/invite', { method: 'POST', body: { baby: baby.id } });
  assert.equal(invitation.token.length, 48);
  await assert.rejects(outsider.collection('invitations').getOne(invitation.id));
  await caregiver.send('/api/babysteps/accept', { method: 'POST', body: { token: invitation.token } });
  await assert.rejects(outsider.send('/api/babysteps/accept', { method: 'POST', body: { token: invitation.token } }));
  assert.equal((await caregiver.collection('babies').getFullList()).length, 1);
  assert.equal((await caregiver.collection('entries').getFullList()).length, 1);
  await assert.rejects(caregiver.collection('babies').getOne(secondBaby.id));
  await caregiver.collection('entries').update(bottle.id, { note: 'Shared correction' });
  await assert.rejects(caregiver.collection('entries').update(bottle.id, { baby: secondBaby.id }));
  await assert.rejects(caregiver.collection('entries').update(bottle.id, { author: caregiver.authStore.record.id }));
  const record = await caregiver.collection('entries').create({ ...payload, author: caregiver.authStore.record.id, kind: 'diaper', category: 'Both', amountMl: 0 });
  assert.equal((await owner.collection('entries').getOne(record.id)).category, 'Both');
  for (const kind of ['nursing', 'sleep', 'tummy', 'pumping', 'solids', 'activity', 'growth', 'temperature', 'medicine', 'vaccine', 'milestone', 'journal']) {
    await owner.collection('entries').create({ ...payload, kind, durationMs: 900000, leftMs: 600000, rightMs: 300000, category: kind === 'activity' ? 'Tummy time' : '', title: `Test ${kind}`, weightKg: 5, temperatureC: 37, dose: 2, doseUnit: 'ml' });
  }
  await assert.rejects(owner.collection('entries').create({ ...payload, kind: 'milestone', title: 'Invalid link', mediaLink: 'https://evil.example/image' }));
  await owner.collection('entries').create({ ...payload, kind: 'milestone', title: 'Shared photo', mediaLink: 'https://photos.app.goo.gl/example' });
  const member = (await owner.collection('memberships').getFullList())[0];
  await assert.rejects(outsider.collection('memberships').create({ baby: baby.id, user: outsider.authStore.record.id, name: 'outsider' }));
  await owner.collection('memberships').delete(member.id);
  await assert.rejects(caregiver.collection('entries').getOne(bottle.id));
  const revoked = await owner.send('/api/babysteps/invite', { method: 'POST', body: { baby: baby.id } });
  await owner.collection('invitations').delete(revoked.id);
  await assert.rejects(caregiver.send('/api/babysteps/accept', { method: 'POST', body: { token: revoked.token } }));
  await owner.collection('babies').delete(baby.id);
  assert.equal((await owner.collection('entries').getFullList()).length, 0);
  console.log('PASS: authentication, multi-baby isolation, all log categories, validation, sharing, immutable ownership, revoked/one-use invites, cascade deletion.');
} catch (e) { console.error(logs); throw e; }
finally {
  server.kill('SIGTERM');
  await new Promise(resolve => { if (server.exitCode !== null) resolve(); else server.once('exit', resolve); });
  await rm(directory, { recursive: true });
}
