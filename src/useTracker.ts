import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientResponseError } from 'pocketbase';
import { deleteRemote, errorMessage, getBabies, getEntries, pb, saveRemote } from './api';
import type { Baby, Entry } from './data';
import { newId } from './data';
import type { Snapshot } from './local';
import { isBabies, isSnapshot, mergePendingEntries, readLocal, snapshotKey, writeLocal } from './local';

export function useTracker(userId: string, babyId: string) {
  const [babies, setBabies] = useState<Baby[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot>({ entries: [], queue: [] });
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const state = useRef(snapshot);
  const busy = useRef(false);
  const requested = useRef(false);
  const syncWaiters = useRef<(() => void)[]>([]);
  const latestSync = useRef<() => Promise<void>>(async () => {});
  const selectedBaby = useRef(babyId);
  selectedBaby.current = babyId;
  const generation = useRef(0);
  const commit = useCallback((value: Snapshot) => {
    writeLocal(snapshotKey(userId), value);
    state.current = value;
    setSnapshot(value);
  }, [userId]);
  const refreshBabies = useCallback(async () => {
    const value = await getBabies();
    writeLocal(`babysteps:babies:${userId}`, value);
    setBabies(value);
    return value;
  }, [userId]);
  const sync = useCallback(async () => {
    setOnline(navigator.onLine);
    if (!ready || !userId || !navigator.onLine) {
      if (!busy.current) syncWaiters.current.splice(0).forEach(resolve => resolve());
      return;
    }
    if (busy.current) {
      requested.current = true;
      return new Promise<void>(resolve => syncWaiters.current.push(resolve));
    }
    busy.current = true; setSyncing(true);
    const run = generation.current;
    try {
      for (const op of [...state.current.queue]) {
        if (op.action === 'save') await saveRemote(op.entry);
        else await deleteRemote(op.entry.id);
        if (generation.current !== run) return;
        commit({ ...state.current, queue: state.current.queue.filter(item => item.id !== op.id) });
      }
      await refreshBabies();
      if (babyId) {
        const remote = await getEntries(babyId);
        if (generation.current !== run) return;
        const pending = state.current.queue;
        const merged = mergePendingEntries(remote, pending, babyId);
        commit({ entries: [...state.current.entries.filter(e => e.baby !== babyId), ...merged], queue: pending });
      }
      setError('');
    } catch (e) {
      const message = errorMessage(e);
      setError(e instanceof ClientResponseError && e.status === 0
        ? 'Offline: changes are saved on this device and will sync when the server is reachable.'
        : message + ' Sync will retry automatically. Pending changes are still on this device; discard only unwanted changes.');
    } finally {
      busy.current = false; setSyncing(false);
      if (requested.current) { requested.current = false; queueMicrotask(() => void latestSync.current()); }
      else { syncWaiters.current.splice(0).forEach(resolve => resolve()); }
    }
  }, [ready, userId, babyId, commit, refreshBabies]);
  latestSync.current = sync;
  useEffect(() => {
    generation.current++;
    try {
      const value = readLocal<Snapshot>(snapshotKey(userId), { entries: [], queue: [] }, isSnapshot);
      state.current = value; setSnapshot(value);
      setBabies(readLocal<Baby[]>(`babysteps:babies:${userId}`, [], isBabies));
      setReady(true);
    } catch (e) { setError(errorMessage(e)); setReady(false); }
    return () => { generation.current++; };
  }, [userId]);
  useEffect(() => {
    if (!ready) return;
    void sync();
    const onOnline = () => { setOnline(true); void sync(); };
    const onOffline = () => setOnline(false);
    const onFocus = () => { void sync(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void sync(); };
    window.addEventListener('online', onOnline); window.addEventListener('offline', onOffline); window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    const poll = window.setInterval(() => { void sync(); }, 30000);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisible); clearInterval(poll); };
  }, [sync, ready]);
  useEffect(() => {
    let disposed = false;
    const unsubscribers: (() => void)[] = [];
    for (const collection of ['entries', 'babies']) {
      pb.collection(collection).subscribe('*', record => {
        if (collection === 'babies' || record.record.baby === selectedBaby.current) void latestSync.current();
      }).then(fn => { if (disposed) fn(); else unsubscribers.push(fn); }).catch(e => setError(errorMessage(e)));
    }
    return () => { disposed = true; unsubscribers.forEach(fn => fn()); };
  }, [userId]);
  async function mutate(entry: Entry, action: 'save' | 'delete') {
    if (!ready) throw new Error('Device storage is not available. No change was saved.');
    const entries = state.current.entries.filter(e => e.id !== entry.id);
    if (action === 'save') entries.push(entry);
    commit({ entries, queue: [...state.current.queue, { id: newId(), entry, action }] });
    void sync();
  }
  async function discardPending(id: string) {
    const op = state.current.queue.find(item => item.id === id);
    if (!op) throw new Error('This pending operation no longer exists.');
    const remote = await getEntries(op.entry.baby);
    const pending = state.current.queue.filter(item => item.id !== id);
    const merged = mergePendingEntries(remote, pending, op.entry.baby);
    commit({ entries: [...state.current.entries.filter(e => e.baby !== op.entry.baby), ...merged], queue: pending });
    await sync();
  }
  return { babies, entries: snapshot.entries.filter(e => e.baby === babyId), queue: snapshot.queue,
    error, ready, syncing, online, sync, refreshBabies, mutate, discardPending };
}
