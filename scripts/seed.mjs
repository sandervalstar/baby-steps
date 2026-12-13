import PocketBase from 'pocketbase';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { seedEntries } from './demo-data.mjs';

const url = process.env.POCKETBASE_URL || 'http://127.0.0.1:8090';
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('Demo seeding is restricted to the local backend.');
const path = '.local/demo-account.json';
await mkdir('.local', { recursive: true });
let accounts;
try { accounts = JSON.parse(await readFile(path, 'utf8')); }
catch (e) {
  if (e.code !== 'ENOENT') throw e;
  accounts = { email: 'demo@babysteps.test', password: crypto.randomUUID() };
  const pb = new PocketBase(url);
  await pb.collection('users').create({ ...accounts, passwordConfirm: accounts.password, name: 'Demo owner' });
  await writeFile(path, JSON.stringify(accounts, null, 2), { mode: 0o600 });
}
const owner = new PocketBase(url);
await owner.collection('users').authWithPassword(accounts.email, accounts.password);
if (!accounts.partner) {
  const partner = { email: 'partner@babysteps.test', password: crypto.randomUUID() };
  await owner.collection('users').create({ ...partner, passwordConfirm: partner.password, name: 'Demo partner' });
  accounts.partner = partner;
  await writeFile(path, JSON.stringify(accounts, null, 2), { mode: 0o600 });
}
const partner = new PocketBase(url);
await partner.collection('users').authWithPassword(accounts.partner.email, accounts.partner.password);
let babies = await owner.collection('babies').getFullList();
for (const [i, name] of ['Oliver — comprehensive demo', 'Mia — comprehensive demo'].entries()) {
  let baby = babies.find(b => b.name === name);
  if (!baby) {
    baby = await owner.collection('babies').create({ name, owner: owner.authStore.record.id, birthday: new Date(Date.now() - (i ? 24 : 12) * 7 * 86400000).toISOString() });
    babies.push(baby);
  }
  const result = await seedEntries(owner, baby.id, new Date(), i);
  const members = await owner.collection('memberships').getFullList({ filter: owner.filter('baby = {:baby} && user = {:user}', { baby: baby.id, user: partner.authStore.record.id }) });
  if (!members.length) {
    const invitation = await owner.send('/api/babysteps/invite', { method: 'POST', body: { baby: baby.id } });
    await partner.send('/api/babysteps/accept', { method: 'POST', body: { token: invitation.token } });
  }
  console.log(`${name}: ${result.added} records added; ${result.scenarios} comprehensive scenarios. Shared with demo partner.`);
}
console.log('Includes 30 days + today, missing days, midnight-spanning sleep, every log kind, all feed/diaper categories, measurements, long notes and milestones.');
console.log('Owner and partner credentials: .local/demo-account.json (ignored by git). Existing records and other accounts were not changed.');
console.log('Photos/videos intentionally stay device-local. Add them through the milestone form; no fake Google Photos links or external images were seeded.');
