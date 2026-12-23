import { describe, expect, it } from 'vitest';
import { average, changeTimer, emptyEntry, OUNCE_ML, reportDays, reportHours, reportWindow, timerValues, validateEntry } from './data';
import type { Entry, TimerState } from './data';

describe('timers', () => {
  it('excludes pause and allows changing sides while paused', () => {
    let timer: TimerState = { id: 'timer', kind: 'nursing', baby: 'baby', started: 1000, segmentStarted: 1000, side: 'left', leftMs: 0, rightMs: 0, elapsedMs: 0 };
    timer = changeTimer(timer, 'pause', 11000);
    timer = changeTimer(timer, 'right', 31000);
    expect(timerValues(timer, 31000)).toEqual({ total: 10000, left: 10000, right: 0 });
    timer = changeTimer(timer, 'resume', 31000);
    expect(timerValues(timer, 36000)).toEqual({ total: 15000, left: 10000, right: 5000 });
    expect(timerValues(JSON.parse(JSON.stringify(timer)), 36000).total).toBe(15000);
  });
  it('keeps sleep and tummy time accurate across a reload', () => {
    const timer: TimerState = { id: 'timer', kind: 'sleep', baby: 'baby', started: 1000, segmentStarted: 1000, side: 'left', leftMs: 0, rightMs: 0, elapsedMs: 0 };
    expect(timerValues(timer, 61000).total).toBe(60000);
    expect(timerValues(changeTimer(timer, 'pause', 61000), 121000).total).toBe(60000);
  });
});
describe('reports', () => {
  const now = new Date(2026, 10, 21, 12).getTime();
  const at = (day: number, hour = 10) => new Date(2026, 10, day, hour).toISOString();
  const entry = (kind: Entry['kind'], time: string, extra: Partial<Entry> = {}) => ({ ...emptyEntry('baby', 'user', kind), time, ...extra });
  it('excludes today and missing days, and keeps feed/diaper stacks exhaustive', () => {
    const records = [
      entry('bottle', at(20), { amountMl: 90 }), entry('nursing', at(20), { durationMs: 60000 }),
      entry('solids', at(20)), entry('diaper', at(20), { category: 'Wet' }), entry('diaper', at(20), { category: 'Dirty' }),
      entry('diaper', at(20), { category: 'Both' }), entry('bottle', at(21), { amountMl: 200 }),
    ];
    const days = reportDays(records, 8, now);
    expect(days).toHaveLength(8);
    expect(average(days, 'bottles')).toBe(90);
    expect(average(days, 'feeds')).toBe(3);
    expect(days[6]).toMatchObject({ milk: 2, solids: 1, diapers: 3, wet: 1, dirty: 1, mixed: 1 });
    expect(average(reportDays([], 8, now), 'sleep')).toBeNull();
  });
  it('splits sleep at local midnight and excludes non-tummy activities', () => {
    const records = [entry('sleep', at(20, 23), { durationMs: 7200000 }),
      entry('tummy', at(20), { durationMs: 300000 }),
      entry('activity', at(20), { durationMs: 420000, category: 'Tummy time' }),
      entry('activity', at(20), { durationMs: 600000, category: 'Play' })];
    const days = reportDays(records, 8, now);
    expect(days[6].sleep).toBe(3600000); expect(days[7].sleep).toBe(3600000);
    expect(days[6].tummy).toBe(720000);
  });
  it('counts exact rolling-hour boundaries and clips durations to the 24-hour window', () => {
    const now = Date.parse('2026-11-01T10:30:00Z');
    const hour = 3600000, start = now - 24 * hour;
    const at = (ms: number) => new Date(ms).toISOString();
    const records = [
      entry('bottle', at(start - 1), { amountMl: 999 }),
      entry('bottle', at(start), { amountMl: 100 }),
      entry('bottle', at(start + hour), { amountMl: 50 }),
      entry('bottle', at(now), { amountMl: 25 }),
      entry('bottle', at(now + 1), { amountMl: 999 }),
      entry('diaper', at(now - hour), { category: 'Both' }),
      entry('sleep', at(start - hour), { durationMs: 2 * hour }),
      entry('sleep', at(now - 30 * 60000), { durationMs: hour }),
      entry('activity', at(now - 90 * 60000), { category: 'Tummy time', durationMs: hour }),
      entry('activity', at(now - hour), { category: 'Play', durationMs: hour }),
    ];
    const total = reportWindow(records, start, now, true);
    const hours = reportHours(records, now);
    expect(hours).toHaveLength(24);
    expect(total).toMatchObject({ bottles: 175, bottleCount: 3, feeds: 3, diapers: 1, mixed: 1, sleep: 1.5 * hour, tummy: hour });
    expect(hours[0]).toMatchObject({ bottles: 100, sleep: hour });
    expect(hours[1].bottles).toBe(50);
    expect(hours[22].tummy).toBe(hour / 2);
    expect(hours[23]).toMatchObject({ bottles: 25, diapers: 1, sleep: hour / 2, tummy: hour / 2 });
    expect(hours.reduce((sum, h) => sum + (h.sleep ?? 0), 0)).toBe(total.sleep);
    expect(hours.at(-1)!.start + hour).toBe(now);
  });
});
describe('validation', () => {
  it('validates volume, time and links', () => {
    const entry = { ...emptyEntry('baby', 'user', 'bottle'), category: 'Formula', amountMl: 3 * OUNCE_ML };
    expect(validateEntry(entry)).toBe('');
    expect(validateEntry({ ...entry, amountMl: NaN })).not.toBe('');
    expect(validateEntry({ ...entry, time: '2099-01-01T00:00:00Z' })).not.toBe('');
    expect(validateEntry({ ...entry, mediaLink: 'https://photos.app.goo.gl/example' })).toBe('');
    expect(validateEntry({ ...entry, mediaLink: 'https://photos.app.goo.gl.evil.com/example' })).not.toBe('');
  });
});
