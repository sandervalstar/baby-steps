export const labels = {
  bottle: 'Bottle feed', nursing: 'Breastfeeding', diaper: 'Diaper change',
  sleep: 'Sleep', tummy: 'Tummy time', pumping: 'Pumping', solids: 'Solid foods',
  activity: 'Activity', growth: 'Growth', temperature: 'Temperature',
  medicine: 'Medicine', vaccine: 'Vaccine', milestone: 'Milestone', journal: 'Journal',
} as const;
export type Kind = keyof typeof labels;
export type Baby = { id: string; name: string; birthday: string; owner: string };
export type Entry = {
  id: string; baby: string; author: string; kind: Kind; time: string;
  title: string; category: string; note: string; amountMl: number; durationMs: number;
  leftMs: number; rightMs: number; weightKg: number; lengthCm: number; headCm: number;
  temperatureC: number; dose: number; doseUnit: string; mediaLink: string; hasLocalMedia: boolean; mediaRevision: string;
};
export type Member = { id: string; baby: string; user: string; name: string };
export type Invitation = { id: string; baby: string; token: string; expires: string };
export type User = { id: string; name: string; email: string; verified: boolean };
export type TimerState = {
  id: string; kind: 'nursing' | 'sleep' | 'tummy'; baby: string; started: number;
  segmentStarted: number | null; side: 'left' | 'right'; leftMs: number; rightMs: number; elapsedMs: number;
};
export type Preferences = {
  darkTheme: 'midnight' | 'graphite' | 'charcoal';
  appearance: 'system' | 'light' | 'dark'; unit: 'ml' | 'oz';
  feeding: 'bottle' | 'nursing'; shortcuts: Kind[]; babyId: string;
};
export const defaultPreferences: Preferences = {
  darkTheme: 'graphite',
  appearance: 'system', unit: 'ml', feeding: 'bottle', shortcuts: ['sleep', 'tummy'], babyId: '',
};
export const OUNCE_ML = 29.5735295625;
export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 15);
export const numberLabel = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function localTime(time = Date.now()): string {
  const d = new Date(time);
  return `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export function durationLabel(ms: number): string {
  if (ms < 60000) return 'Under 1 min';
  const minutes = Math.floor(ms / 60000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}
export function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
export function volumeLabel(ml: number, unit: Preferences['unit']): string {
  return `${numberLabel(unit === 'ml' ? ml : ml / OUNCE_ML)} ${unit === 'ml' ? 'ml' : 'fl oz'}`;
}
export function emptyEntry(baby: string, author: string, kind: Kind): Entry {
  return { id: newId(), baby, author, kind, time: new Date().toISOString(), title: '', category: '',
    note: '', amountMl: 0, durationMs: 0, leftMs: 0, rightMs: 0, weightKg: 0, lengthCm: 0,
    headCm: 0, temperatureC: 0, dose: 0, doseUnit: '', mediaLink: '', hasLocalMedia: false, mediaRevision: '' };
}
export function validateEntry(entry: Entry, now = Date.now()): string {
  if (!Number.isFinite(Date.parse(entry.time)) || Date.parse(entry.time) > now) return 'Choose a valid date and time that is not in the future.';
  for (const name of ['amountMl', 'durationMs', 'leftMs', 'rightMs', 'weightKg', 'lengthCm', 'headCm', 'temperatureC', 'dose'] as const) {
    if (!Number.isFinite(entry[name]) || entry[name] < 0) return 'Measurements must be finite, nonnegative numbers.';
  }
  if (['bottle', 'pumping'].includes(entry.kind) && !(entry.amountMl > 0 && entry.amountMl <= 2000)) return 'Enter a volume between 0 and 2000 ml.';
  if (['nursing', 'sleep', 'tummy', 'activity'].includes(entry.kind) && !(entry.durationMs > 0 && entry.durationMs <= 604800000)) return 'Enter a duration greater than zero, up to 7 days.';
  if (entry.kind === 'nursing' && Math.abs(entry.leftMs + entry.rightMs - entry.durationMs) > 1) return 'Left and right times must add up to the feeding duration.';
  if (entry.kind === 'diaper' && !['Wet', 'Dirty', 'Both'].includes(entry.category)) return 'Choose a diaper type.';
  if (entry.kind === 'bottle' && !['Breast milk', 'Formula'].includes(entry.category)) return 'Choose a milk type.';
  if (['solids', 'medicine', 'vaccine', 'milestone', 'journal', 'activity'].includes(entry.kind) && !entry.title.trim()) return 'Enter a title or name.';
  if (entry.kind === 'growth') {
    if (![entry.weightKg, entry.lengthCm, entry.headCm].some(v => v > 0)) return 'Enter at least one growth measurement.';
    if (entry.weightKg > 100 || entry.lengthCm > 250 || entry.headCm > 100) return 'Check the growth measurement units.';
  }
  if (entry.kind === 'temperature' && (entry.temperatureC < 30 || entry.temperatureC > 45)) return 'Enter a temperature between 30 and 45 C.';
  if (entry.kind === 'medicine' && (!(entry.dose > 0 && entry.dose <= 10000) || !['ml', 'mg', 'drops', 'tablets'].includes(entry.doseUnit))) return 'Enter a dose and choose its unit.';
  if (entry.mediaLink) {
    try {
      const url = new URL(entry.mediaLink);
      if (url.protocol !== 'https:' || !['photos.google.com', 'photos.app.goo.gl'].includes(url.hostname)) return 'Use an HTTPS Google Photos sharing link.';
    } catch { return 'Use a valid Google Photos sharing link.'; }
  }
  return '';
}
export function entryTitle(entry: Entry, unit: Preferences['unit']): string {
  if (['bottle', 'pumping'].includes(entry.kind)) return `${volumeLabel(entry.amountMl, unit)} ${entry.kind === 'bottle' ? 'bottle' : 'pumped'}`;
  if (entry.kind === 'diaper') return `${entry.category === 'Both' ? 'Wet & dirty' : entry.category} diaper`;
  if (['nursing', 'sleep', 'tummy', 'activity'].includes(entry.kind)) return `${entry.title || labels[entry.kind]} · ${durationLabel(entry.durationMs)}`;
  if (entry.kind === 'temperature') return `${numberLabel(entry.temperatureC)} °C`;
  if (entry.kind === 'growth') return [
    entry.weightKg && `${numberLabel(entry.weightKg)} kg`,
    entry.lengthCm && `${numberLabel(entry.lengthCm)} cm length`,
    entry.headCm && `${numberLabel(entry.headCm)} cm head`,
  ].filter(Boolean).join(' · ');
  if (entry.kind === 'medicine') return `${entry.title} · ${numberLabel(entry.dose)} ${entry.doseUnit}`;
  return entry.title || labels[entry.kind];
}
export function timerValues(timer: TimerState, now: number): { total: number; left: number; right: number } {
  const segment = timer.segmentStarted === null ? 0 : Math.max(0, now - timer.segmentStarted);
  const left = timer.leftMs + (timer.kind === 'nursing' && timer.side === 'left' ? segment : 0);
  const right = timer.rightMs + (timer.kind === 'nursing' && timer.side === 'right' ? segment : 0);
  return { total: timer.kind === 'nursing' ? left + right : timer.elapsedMs + segment, left, right };
}
export function changeTimer(timer: TimerState, action: 'pause' | 'resume' | 'left' | 'right', now: number): TimerState {
  const value = timerValues(timer, now);
  return { ...timer, leftMs: value.left, rightMs: value.right, elapsedMs: value.total,
    side: action === 'left' || action === 'right' ? action : timer.side,
    segmentStarted: action === 'pause' ? null : action === 'resume' || timer.segmentStarted !== null ? now : null };
}
export type Metric = 'bottles' | 'feeds' | 'diapers' | 'sleep' | 'tummy';
export type ReportDay = {
  start: number; partial: boolean; bottles: number | null; bottleCount: number;
  feeds: number | null; milk: number; solids: number; diapers: number | null;
  wet: number; dirty: number; mixed: number; sleep: number | null; tummy: number | null;
};
export function reportWindow(entries: Entry[], start: number, end: number, includeEnd = false): ReportDay {
  const selected = entries.filter(e => {
    const time = Date.parse(e.time);
    return time >= start && (time < end || (includeEnd && time === end));
  });
  const bottles = selected.filter(e => e.kind === 'bottle');
  const milk = selected.filter(e => ['bottle', 'nursing'].includes(e.kind)).length;
  const solids = selected.filter(e => e.kind === 'solids').length;
  const diapers = selected.filter(e => e.kind === 'diaper');
  const durations = (kind: 'sleep' | 'tummy') => {
    const portions = entries.filter(e => e.kind === kind || (kind === 'tummy' && e.kind === 'activity' && e.category === 'Tummy time'))
      .map(e => Math.max(0, Math.min(end, Date.parse(e.time) + e.durationMs) - Math.max(start, Date.parse(e.time)))).filter(v => v > 0);
    return portions.length ? portions.reduce((a, b) => a + b, 0) : null;
  };
  return { start, partial: false, bottles: bottles.length ? bottles.reduce((sum, e) => sum + e.amountMl, 0) : null,
    bottleCount: bottles.length, feeds: milk + solids || null, milk, solids, diapers: diapers.length || null,
    wet: diapers.filter(e => e.category === 'Wet').length, dirty: diapers.filter(e => e.category === 'Dirty').length,
    mixed: diapers.filter(e => e.category === 'Both').length, sleep: durations('sleep'), tummy: durations('tummy') };
}
export function reportHours(entries: Entry[], now = Date.now()): ReportDay[] {
  const hour = 3600000;
  return Array.from({ length: 24 }, (_, i) =>
    reportWindow(entries, now - (24 - i) * hour, now - (23 - i) * hour, i === 23));
}
export function reportDays(entries: Entry[], days: number, now = Date.now()): ReportDay[] {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(today); date.setDate(date.getDate() - days + 1 + i);
    const next = new Date(date); next.setDate(date.getDate() + 1);
    const start = date.getTime(), end = Math.min(next.getTime(), now);
    return { ...reportWindow(entries, start, end, i === days - 1), partial: i === days - 1 };
  });
}
export function average(days: ReportDay[], metric: Metric): number | null {
  const logged = days.filter(d => !d.partial && d[metric] !== null);
  return logged.length ? logged.reduce((sum, d) => sum + (d[metric] ?? 0), 0) / logged.length : null;
}
