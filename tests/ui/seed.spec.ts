import { test, expect } from './fixtures';
import { comprehensiveEntries } from '../../scripts/demo-data.mjs';

test('comprehensive seed remains complete, deterministic, synthetic and non-future at midnight', async () => {
  const now = new Date(2026, 10, 21, 0, 1);
  const records = comprehensiveEntries('synthetic-baby', 'synthetic-author', now);
  expect(records).toHaveLength(559);
  expect(new Set(records.map(entry => entry.id)).size).toBe(559);
  expect(new Set(records.map(entry => entry.kind)).size).toBe(14);
  expect(records.every(entry => Date.parse(entry.time) <= now.getTime())).toBe(true);
  const today = records.filter(entry => entry.time.startsWith(now.toISOString().split('T')[0]) && new Date(entry.time).getDate() === now.getDate());
  expect(today).toHaveLength(6);
  expect(today.filter(entry => entry.kind === 'diaper').map(entry => entry.category).sort()).toEqual(['Both', 'Dirty', 'Wet']);
  expect(records.every(entry => !entry.mediaLink && !entry.hasLocalMedia)).toBe(true);
  expect(comprehensiveEntries('synthetic-baby', 'synthetic-author', new Date(now.getTime() + 3600000)).map(entry => entry.id)).toEqual(records.map(entry => entry.id));
});
