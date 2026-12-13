import type { Entry, Preferences, TimerState } from './data';
import { defaultPreferences, labels } from './data';

export type Operation = { id: string; action: 'save' | 'delete'; entry: Entry };
export type Snapshot = { entries: Entry[]; queue: Operation[] };
export function mergePendingEntries(remote: Entry[], pending: Operation[], baby: string): Entry[] {
  const merged = new Map(remote.map(entry => [entry.id, entry]));
  for (const op of pending.filter(op => op.entry.baby === baby)) {
    if (op.action === 'delete') merged.delete(op.entry.id);
    else merged.set(op.entry.id, op.entry);
  }
  return [...merged.values()];
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}
export function isEntry(value: unknown): value is Entry {
  return object(value) && typeof value.kind === 'string' && Object.hasOwn(labels, value.kind)
    && ['id', 'baby', 'author', 'time', 'title', 'category', 'note', 'doseUnit', 'mediaLink', 'mediaRevision'].every(key => typeof value[key] === 'string')
    && typeof value.time === 'string' && Number.isFinite(Date.parse(value.time))
    && ['amountMl', 'durationMs', 'leftMs', 'rightMs', 'weightKg', 'lengthCm', 'headCm', 'temperatureC', 'dose'].every(key => typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0)
    && typeof value.hasLocalMedia === 'boolean';
}
export function isSnapshot(value: unknown): value is Snapshot {
  return object(value) && Array.isArray(value.entries) && value.entries.every(isEntry)
    && Array.isArray(value.queue) && value.queue.every(op => object(op) && typeof op.id === 'string' && ['save', 'delete'].includes(String(op.action)) && isEntry(op.entry));
}
type StoredPreferences = Omit<Preferences, 'darkTheme'> & Partial<Pick<Preferences, 'darkTheme'>>;
function isPreferences(value: unknown): value is StoredPreferences {
  return object(value) && ['system', 'light', 'dark'].includes(String(value.appearance))
    && (value.darkTheme === undefined || ['midnight', 'graphite', 'charcoal'].includes(String(value.darkTheme)))
    && ['ml', 'oz'].includes(String(value.unit)) && ['bottle', 'nursing'].includes(String(value.feeding))
    && typeof value.babyId === 'string' && Array.isArray(value.shortcuts)
    && value.shortcuts.every(kind => typeof kind === 'string' && Object.hasOwn(labels, kind));
}
function isTimers(value: unknown): value is TimerState[] {
  return Array.isArray(value) && value.every(t => object(t) && typeof t.id === 'string' && typeof t.baby === 'string'
    && ['nursing', 'sleep', 'tummy'].includes(String(t.kind)) && ['left', 'right'].includes(String(t.side))
    && ['started', 'leftMs', 'rightMs', 'elapsedMs'].every(key => typeof t[key] === 'number' && Number.isFinite(t[key]) && t[key] >= 0)
    && (t.segmentStarted === null || (typeof t.segmentStarted === 'number' && Number.isFinite(t.segmentStarted))));
}
export function isBabies(value: unknown): value is import('./data').Baby[] {
  return Array.isArray(value) && value.every(b => object(b) && ['id', 'owner', 'name', 'birthday'].every(key => typeof b[key] === 'string') && typeof b.birthday === 'string' && Number.isFinite(Date.parse(b.birthday)));
}
export function readLocal<T>(key: string, initial: T, validate: (value: unknown) => value is T): T {
  const raw = localStorage.getItem(key);
  if (raw === null) return initial;
  const parsed: unknown = JSON.parse(raw);
  if (!validate(parsed)) throw new Error('Stored BabySteps data is invalid. Export or back up device storage before resetting it.');
  return parsed;
}
export function writeLocal(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}
export const snapshotKey = (user: string) => `babysteps:records:${user}`;
export const preferencesKey = (user: string) => `babysteps:preferences:${user}`;
export const timersKey = (user: string) => `babysteps:timers:${user}`;
export function preferences(user: string): Preferences {
  return { ...defaultPreferences, ...readLocal<StoredPreferences>(preferencesKey(user), defaultPreferences, isPreferences) };
}
export function readTimers(user: string): TimerState[] { return readLocal(timersKey(user), [], isTimers); }

let database: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('babysteps-media', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('media');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}
export type LocalMedia = { blob: Blob; name: string; type: string };
type StoredMedia = { blob: Blob | ArrayBuffer; name: string; type: string };
export async function mediaStore(user: string, entry: string, value?: LocalMedia | null): Promise<LocalMedia | undefined> {
  const database = await db();
  // WebKit can fail to persist native File/Blob values in IndexedDB.
  const stored = value ? { ...value, blob: await value.blob.arrayBuffer() } : value;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('media', value === undefined ? 'readonly' : 'readwrite');
    const store = transaction.objectStore('media');
    const key = `${user}:${entry}`;
    const request = value === undefined ? store.get(key) : value === null ? store.delete(key) : store.put(stored, key);
    let result: LocalMedia | undefined;
    request.onsuccess = () => {
      const media = value === undefined ? request.result as StoredMedia | undefined : value ?? undefined;
      result = media ? { ...media, blob: media.blob instanceof Blob ? media.blob : new Blob([media.blob], { type: media.type }) } : undefined;
    };
    transaction.oncomplete = () => resolve(result);
    const failure = () => reject(request.error ?? transaction.error ?? new Error('Could not persist the attachment in device storage.'));
    request.onerror = failure;
    transaction.onerror = failure;
    transaction.onabort = failure;
  });
}
