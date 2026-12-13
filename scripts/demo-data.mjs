import { createHash } from 'node:crypto';

export function comprehensiveEntries(baby, author, now = new Date(), variant = 0) {
  const records = [];
  const at = (offset, hour, minute = 0) => {
    const d = new Date(now); d.setDate(d.getDate() - offset); d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const today = minutesAgo => new Date(Math.max(midnight.getTime(), now.getTime() - minutesAgo * 60000)).toISOString();
  const add = (key, kind, time, fields = {}) => records.push({
    id: createHash('sha256').update(`babysteps-comprehensive-v2:${baby}:${key}`).digest('hex').slice(0, 15),
    baby, author, kind, time, note: 'Synthetic comprehensive demo data — no real baby information.',
    ...fields,
  });
  for (let day = 30; day >= 1; day--) {
    if ([9, 18, 27].includes(day)) continue;
    for (const [i, hour] of [2, 6, 10, 14, 18, 22].entries()) {
      add(`bottle-${day}-${i}`, 'bottle', at(day, hour), { amountMl: (variant ? 60 : 90) + (day % 3) * 15, category: i % 2 ? 'Formula' : 'Breast milk' });
    }
    add(`nursing-${day}`, 'nursing', at(day, 8), { durationMs: 900000, leftMs: 600000, rightMs: 300000 });
    for (const [i, hour] of [9, 17].entries()) add(`solids-${day}-${i}`, 'solids', at(day, hour), { title: ['Banana', 'Avocado', 'Oatmeal'][(day + i) % 3] });
    for (const [i, category] of ['Wet', 'Dirty', 'Both', 'Wet', 'Both'].entries()) add(`diaper-${day}-${i}`, 'diaper', at(day, 3 + i * 4, 15), { category });
    add(`sleep-${day}`, 'sleep', at(day, 0), { durationMs: 6 * 3600000 });
    add(`nap-${day}`, 'sleep', at(day, 12), { durationMs: (45 + day % 3 * 15) * 60000 });
    add(`tummy-${day}`, 'tummy', at(day, 11), { durationMs: (5 + day % 4) * 60000 });
    add(`activity-tummy-${day}`, 'activity', at(day, 16), { title: 'Tummy time on the mat', category: 'Tummy time', durationMs: 7 * 60000 });
    add(`activity-play-${day}`, 'activity', at(day, 15), { title: 'Play with a rattle', category: 'Play', durationMs: 10 * 60000 });
    add(`pumping-${day}`, 'pumping', at(day, 7), { amountMl: 75 + day % 3 * 15 });
    if (day % 7 === 0) add(`growth-${day}`, 'growth', at(day, 10, 30), { weightKg: 5.3 + (30 - day) / 100, lengthCm: 58 + (30 - day) / 10, headCm: 39 });
  }
  add('cross-midnight-sleep', 'sleep', at(2, 23), { durationMs: 2 * 3600000 });
  for (const [i, category] of ['Breast milk', 'Formula'].entries()) add(`today-bottle-${i}`, 'bottle', today(180 - i * 30), { amountMl: 90 + i * 30, category });
  for (const [i, category] of ['Wet', 'Dirty', 'Both'].entries()) add(`today-diaper-${i}`, 'diaper', today(120 - i * 20), { category });
  add('today-solids', 'solids', today(10), { title: 'Mashed avocado' });
  add('temperature', 'temperature', at(1, 9, 30), { temperatureC: 37.2 });
  add('medicine', 'medicine', at(2, 9, 30), { title: 'Example medicine (demo only)', dose: 2.5, doseUnit: 'ml', note: 'Synthetic observation, not a dosage recommendation.' });
  add('vaccine', 'vaccine', at(14, 10, 30), { title: 'Example vaccination visit', note: 'Synthetic demo record, not a vaccination schedule.' });
  add('journal', 'journal', at(1, 20), { title: 'A busy little day', note: 'Long multiline note for layout testing.\nFeeds, naps, a walk and lots of cuddles.\nEverything here is synthetic test data.' });
  for (const [offset, title] of [[1, 'A little giggle'], [8, 'Found those little hands'], [15, 'First big smile'], [25, 'A new discovery']]) {
    add(`milestone-${offset}`, 'milestone', at(offset, 13), { title, note: 'Synthetic milestone. Add your own device-local photo/video or a real Google Photos sharing link.' });
  }
  return records;
}

export async function seedEntries(pb, baby, now = new Date(), variant = 0) {
  const existing = await pb.collection('entries').getFullList({ filter: pb.filter('baby = {:baby}', { baby }), fields: 'id' });
  const ids = new Set(existing.map(e => e.id));
  const entries = comprehensiveEntries(baby, pb.authStore.record.id, now, variant);
  let added = 0;
  for (const entry of entries) {
    if (!ids.has(entry.id)) { await pb.collection('entries').create(entry); added++; }
  }
  return { added, scenarios: entries.length };
}
