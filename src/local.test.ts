import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultPreferences, emptyEntry } from './data';
import { isSnapshot, mergePendingEntries, preferences, readLocal } from './local';

afterEach(() => vi.unstubAllGlobals());
describe('persistent offline records', () => {
  it('loads saved dark themes and preserves preferences created before theme selection', () => {
    const { darkTheme: _theme, ...legacy } = defaultPreferences;
    vi.stubGlobal('localStorage', { getItem: (key: string) => JSON.stringify(
      key.endsWith(':legacy') ? { ...legacy, appearance: 'light', unit: 'oz' } : { ...defaultPreferences, darkTheme: 'midnight' },
    ) });
    expect(preferences('legacy')).toMatchObject({ darkTheme: 'graphite', appearance: 'light', unit: 'oz' });
    expect(preferences('current').darkTheme).toBe('midnight');
  });
  it('rejects unknown dark themes instead of silently resetting preferences', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ...defaultPreferences, darkTheme: 'unknown' }) });
    expect(() => preferences('user')).toThrow('Stored BabySteps data is invalid');
  });
  it('round-trips a pending operation and keeps account keys separate', () => {
    const value = { entries: [emptyEntry('baby', 'user', 'diaper')], queue: [] };
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'user' ? JSON.stringify(value) : null });
    expect(readLocal('user', { entries: [], queue: [] }, isSnapshot).entries).toHaveLength(1);
    expect(readLocal('other', { entries: [], queue: [] }, isSnapshot).entries).toHaveLength(0);
  });
  it('does not silently overwrite corrupt cached data', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ entries: 'broken', queue: [] }) });
    expect(() => readLocal('user', { entries: [], queue: [] }, isSnapshot)).toThrow('Stored BabySteps data is invalid');
  });
  it('merges queued revisions in order without duplicates or resurrecting deletions', () => {
    const original = emptyEntry('baby', 'user', 'bottle');
    const corrected = { ...original, amountMl: 140 };
    const queue = [
      { id: 'first', entry: original, action: 'save' as const },
      { id: 'second', entry: corrected, action: 'save' as const },
      { id: 'deleted', entry: corrected, action: 'delete' as const },
    ];
    expect(mergePendingEntries([original], queue.slice(0, 2), 'baby')).toEqual([corrected]);
    expect(mergePendingEntries([original], queue, 'baby')).toEqual([]);
    expect(mergePendingEntries([original], [...queue, { id: 'undo', entry: corrected, action: 'save' }], 'baby')).toEqual([corrected]);
    expect(mergePendingEntries([original], queue, 'another-baby')).toEqual([original]);
  });
});
