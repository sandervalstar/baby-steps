import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { IonApp, IonButton, IonContent, IonItem, IonLabel, IonModal, IonPage, IonRefresher, IonRefresherContent } from '@ionic/react';
import { arrowDownOutline } from 'ionicons/icons';
import { Capacitor } from '@capacitor/core';
import { Baby as BabyIcon, Check, ChevronLeft, ChevronRight, Droplets, House, List, Milk, Moon, Plus, Sprout, Timer, X, ChartNoAxesCombined, Users } from 'lucide-react';
import { acceptInvite, backendUrl, currentUser, errorMessage, getInvitations, getMembers, invite, pb } from './api';
import type { Baby, Entry, Invitation, Kind, Member, Preferences, TimerState, User } from './data';
import { changeTimer, clock, dayKey, defaultPreferences, emptyEntry, entryTitle, labels, newId, OUNCE_ML, timerValues, validateEntry } from './data';
import { mediaStore, preferences, preferencesKey, readTimers, timersKey, writeLocal } from './local';
import type { LocalMedia } from './local';
import { useTracker } from './useTracker';
import Auth from './Auth';
import EntryForm from './EntryForm';
import Milestones from './Milestones';
import Reports from './Reports';
import { useRegisterSW } from 'virtual:pwa-register/react';

type View = 'Home' | 'Logs' | 'Reports' | 'More';
type Dialog = { type: 'entry'; entry: Entry; existing: boolean } | { type: 'baby'; baby?: Baby } | { type: 'feeding' } | { type: 'past' } | { type: 'shortcuts' } | { type: 'caregivers' } | null;
const nav = [{ view: 'Home', icon: House }, { view: 'Logs', icon: List }, { view: 'Reports', icon: ChartNoAxesCombined }, { view: 'More', icon: Sprout }] as const;
const shortcutKinds: Kind[] = ['sleep', 'tummy', 'pumping', 'solids', 'activity', 'growth', 'temperature', 'medicine', 'vaccine', 'milestone', 'journal'];

function DiaperIcon({ type }: { type: string }) {
  return <span className="diaper-icon" aria-hidden="true">
    {type !== 'Dirty' && <Droplets size={20} />}
    {type !== 'Wet' && <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 9c-2-2 2-3 2-6 4 1 5 3 4 6 5-1 6 4 3 5 5 1 4 6 0 6H7c-5 0-6-5-2-6-3-2-1-6 3-5Z" />
    </svg>}
  </span>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(currentUser);
  const [appearance, setAppearance] = useState<Preferences['appearance']>('system');
  const [darkTheme, setDarkTheme] = useState<Preferences['darkTheme']>('graphite');
  useEffect(() => pb.authStore.onChange(() => setUser(currentUser())), []);
  useEffect(() => {
    if (!currentUser()) return;
    pb.collection('users').authRefresh().catch(e => {
      if (e.status === 401 || e.status === 403) pb.authStore.clear();
      else console.error('Session refresh unavailable; retaining offline session', e);
    });
  }, []);
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const root = document.documentElement;
      root.dataset.darkTheme = darkTheme;
      root.classList.toggle('dark', appearance === 'dark' || (appearance === 'system' && system.matches));
    };
    apply(); system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [appearance, darkTheme]);
  return <IonApp><IonPage><IonContent>{user ? <Tracker key={user.id} user={user} setAppearance={setAppearance} setDarkTheme={setDarkTheme} /> : <Auth />}{!Capacitor.isNativePlatform() && <PwaUpdate />}</IonContent></IonPage></IonApp>;
}

function PwaUpdate() {
  const [error, setError] = useState('');
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisterError: e => { console.error('Offline app registration failed', e); setError('Offline installation failed. Reload while connected to try again.'); },
  });
  return error ? <p className="error" role="alert">{error}</p> : needRefresh ? <div className="snackbar"><span>A BabySteps update is available. Saved timers and pending records will be retained.</span><IonButton type="button" fill="outline" onClick={() => void updateServiceWorker(true)}><span className="button-content">Update</span></IonButton><IonButton type="button" fill="outline" onClick={() => setNeedRefresh(false)}><span className="button-content">Later</span></IonButton></div> : null;
}

function quickAmount(ml: number, unit: Preferences['unit']) {
  const maximum = unit === 'ml' ? 2000 : 2000 / OUNCE_ML;
  const value = unit === 'ml' ? ml : ml / OUNCE_ML;
  const precision = value < 0.01 ? 6 : 2;
  const scale = 10 ** precision;
  return String(Math.min(Number(value.toFixed(precision)), Math.floor(maximum * scale) / scale));
}

function useQuickAmount(entries: Entry[], babyId: string, unit: Preferences['unit'], kind: 'bottle' | 'pumping') {
  const [amount, setAmount] = useState('90');
  const draft = useRef({ babyId: '', unit, dirty: false });
  const latest = entries.filter(entry => entry.kind === kind).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
  useEffect(() => {
    const previous = draft.current;
    if (previous.babyId !== babyId) previous.dirty = false;
    if (!previous.dirty) {
      const value = latest?.amountMl ?? (unit === 'ml' ? 90 : 3 * OUNCE_ML);
      setAmount(quickAmount(value, unit));
    } else if (previous.unit !== unit) {
      const oldUnit = previous.unit;
      setAmount(value => {
        if (!value) return value;
        const ml = Number(value) * (oldUnit === 'ml' ? 1 : OUNCE_ML);
        return quickAmount(ml, unit);
      });
    }
    previous.babyId = babyId; previous.unit = unit;
  }, [babyId, unit, latest?.id, latest?.amountMl]);
  function changeAmount(value: string) { draft.current.dirty = true; setAmount(value); }
  function saved() { draft.current.dirty = false; }
  function amountMl() { return !draft.current.dirty && latest ? latest.amountMl : Number(amount) * (unit === 'ml' ? 1 : OUNCE_ML); }
  return { amount, changeAmount, saved, amountMl };
}

function Tracker({ user, setAppearance, setDarkTheme }: { user: User; setAppearance: (appearance: Preferences['appearance']) => void; setDarkTheme: (theme: Preferences['darkTheme']) => void }) {
  const [prefs, setPrefs] = useState<Preferences>(defaultPreferences);
  const [timers, setTimers] = useState<TimerState[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>('Home');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [now, setNow] = useState(Date.now());
  const [milk, setMilk] = useState('Breast milk');
  const [note, setNote] = useState('');
  const [activeSide, setActiveSide] = useState<'left' | 'right'>('left');
  const [feedingOverride, setFeedingOverride] = useState<Preferences['feeding'] | null>(null);
  const [day, setDay] = useState(dayKey(new Date()));
  const [filter, setFilter] = useState<Kind | ''>('');
  const [undo, setUndo] = useState<{ entry: Entry; action: 'save' | 'delete'; previous?: Entry; previousMedia?: LocalMedia | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [inviteLink, setInviteLink] = useState('');
  const tracker = useTracker(user.id, prefs.babyId);
  const baby = tracker.babies.find(b => b.id === prefs.babyId);
  const entries = tracker.entries;
  const bottleAmount = useQuickAmount(entries, baby?.id || '', prefs.unit, 'bottle');
  const pumpingAmount = useQuickAmount(entries, baby?.id || '', prefs.unit, 'pumping');
  const running = timers.filter(t => t.baby === baby?.id);
  const nursing = running.find(t => t.kind === 'nursing');
  const feedingMode = nursing ? 'nursing' : feedingOverride || prefs.feeding;
  const heading = useRef<HTMLHeadingElement>(null);
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const inviteToken = useRef(new URL(location.href).searchParams.get('invite'));
  useEffect(() => {
    try {
      const p = preferences(user.id); setPrefs(p); setAppearance(p.appearance); setDarkTheme(p.darkTheme);
      setTimers(readTimers(user.id)); setStorageReady(true);
    } catch (e) { setError(errorMessage(e)); }
  }, [user.id, setAppearance, setDarkTheme]);
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (tracker.babies.length && !baby) updatePrefs({ babyId: tracker.babies[0].id });
  }, [tracker.babies, baby]);
  useEffect(() => { if (view !== 'Home') heading.current?.focus(); }, [view]);
  useEffect(() => {
    if (!notice && !undo) return;
    const timeout = window.setTimeout(() => { setNotice(''); setUndo(null); }, 15000);
    return () => clearTimeout(timeout);
  }, [notice, undo]);
  function updatePrefs(change: Partial<Preferences>) {
    try {
      const updated = { ...prefs, ...change };
      writeLocal(preferencesKey(user.id), updated); setPrefs(updated); setAppearance(updated.appearance); setDarkTheme(updated.darkTheme);
    } catch (e) { setError(errorMessage(e)); }
  }
  function persistTimers(value: TimerState[]) {
    writeLocal(timersKey(user.id), value); setTimers(value);
  }
  async function execute(task: () => Promise<void>) {
    setError(''); setSaving(true);
    try { await task(); } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }
  function openEntry(kind: Kind, earlier = false) {
    if (!baby) { setDialog({ type: 'baby' }); return; }
    const entry = emptyEntry(baby.id, user.id, kind);
    if (earlier) entry.time = new Date(Date.now() - 1800000).toISOString();
    setDialog({ type: 'entry', entry, existing: false });
  }
  async function saveEntry(entry: Entry, file: File | null = null, removeMedia = false) {
    const validation = validateEntry(entry);
    if (validation) throw new Error(validation);
    const previousMedia = file || removeMedia ? await mediaStore(user.id, entry.id) ?? null : undefined;
    if (file) {
      await mediaStore(user.id, entry.id, { blob: file, name: file.name, type: file.type });
      entry = { ...entry, hasLocalMedia: true, mediaRevision: newId() };
    } else if (removeMedia) {
      await mediaStore(user.id, entry.id, null);
      entry = { ...entry, hasLocalMedia: false, mediaRevision: newId() };
    }
    const previous = entries.find(e => e.id === entry.id);
    try { await tracker.mutate(entry, 'save'); }
    catch (e) {
      if (previousMedia !== undefined) await mediaStore(user.id, entry.id, previousMedia);
      throw e;
    }
    if (entry.kind === 'bottle' || entry.kind === 'nursing') setFeedingOverride(null);
    setUndo({ entry, previous, previousMedia, action: 'save' });
    setDialog(null);
    setNotice('Saved');
  }
  async function saveBottle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await execute(async () => {
      if (!baby) throw new Error('Select a baby first.');
      const entry = { ...emptyEntry(baby.id, user.id, 'bottle'), amountMl: bottleAmount.amountMl(), category: milk, note };
      await saveEntry(entry); bottleAmount.saved(); setNote('');
    });
  }
  async function savePumping(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await execute(async () => {
      if (!baby) throw new Error('Select a baby first.');
      const entry = { ...emptyEntry(baby.id, user.id, 'pumping'), amountMl: pumpingAmount.amountMl() };
      await saveEntry(entry); pumpingAmount.saved();
    });
  }
  async function saveDiaper(category: string) {
    await execute(async () => {
      if (!baby) throw new Error('Select a baby first.');
      await saveEntry({ ...emptyEntry(baby.id, user.id, 'diaper'), category });
    });
  }
  function startTimer(kind: TimerState['kind']) {
    try {
      if (!baby || !storageReady) throw new Error('Device storage is not ready. Timer was not started.');
      if (timers.some(t => t.baby === baby.id && t.kind === kind)) throw new Error('This timer is already running.');
      persistTimers([...timers, { id: newId(), kind, baby: baby.id, started: Date.now(), segmentStarted: Date.now(), side: activeSide, leftMs: 0, rightMs: 0, elapsedMs: 0 }]);
    } catch (e) { setError(errorMessage(e)); }
  }
  function modifyTimer(timer: TimerState, action: 'pause' | 'resume' | 'left' | 'right') {
    try { persistTimers(timers.map(t => t === timer ? changeTimer(t, action, Date.now()) : t)); }
    catch (e) { setError(errorMessage(e)); }
  }
  async function finishTimer(timer: TimerState) {
    await execute(async () => {
      const values = timerValues(timer, Date.now());
      const entry = { ...emptyEntry(timer.baby, user.id, timer.kind),
        id: timer.id, time: new Date(timer.started).toISOString(), durationMs: values.total, leftMs: values.left, rightMs: values.right };
      await saveEntry(entry);
      persistTimers(timers.filter(t => t !== timer));
    });
  }
  async function undoLast() {
    const item = undo;
    if (!item) return;
    await execute(async () => {
      if (item.previousMedia !== undefined) await mediaStore(user.id, item.entry.id, item.previousMedia);
      const restored = item.previous || item.entry;
      await tracker.mutate(item.action === 'delete' ? { ...restored, author: user.id } : restored, item.action === 'delete' || item.previous ? 'save' : 'delete');
      setUndo(null); setNotice('');
    });
  }
  async function removeEntry(entry: Entry) {
    await tracker.mutate(entry, 'delete'); setUndo({ entry, action: 'delete' });
    setDialog(null); setNotice('Deleted');
  }
  const last = (predicate: (entry: Entry) => boolean) => entries.filter(predicate).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
  const ago = (entry?: Entry) => {
    if (!entry) return 'No logs yet';
    const minutes = Math.max(0, Math.floor((now - Date.parse(entry.time)) / 60000));
    return minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m ago` : new Date(entry.time).toLocaleDateString();
  };
  const visibleShortcuts = [...new Set([...prefs.shortcuts, ...running.filter(t => t.kind !== 'nursing').map(t => t.kind)])];
  function timerCard(kind: 'sleep' | 'tummy') {
    const timer = running.find(t => t.kind === kind);
    return <div className={`shortcut ${kind}`} key={kind}>
      <h3>{kind === 'sleep' ? <Moon size={20} /> : <Timer size={20} />}{labels[kind]}</h3>
      {timer ? <><strong className="timer-small">{clock(timerValues(timer, now).total)}</strong><div className="timer-actions"><IonButton type="button" fill="outline" disabled={saving} onClick={() => modifyTimer(timer, timer.segmentStarted === null ? 'resume' : 'pause')}><span className="button-content">{timer.segmentStarted === null ? 'Resume' : 'Pause'}</span></IonButton><IonButton type="button" fill="outline" disabled={saving} onClick={() => void finishTimer(timer)}><span className="button-content">Finish & save</span></IonButton></div></> : <IonButton type="button" fill="outline" disabled={!storageReady} onClick={() => startTimer(kind)}><span className="button-content">Start timer</span></IonButton>}
    </div>;
  }
  async function loadCaregivers() {
    if (!baby) return;
    await execute(async () => {
      const [m, i] = await Promise.all([getMembers(baby.id), baby.owner === user.id ? getInvitations(baby.id) : Promise.resolve([])]);
      setMembers(m); setInvites(i); setInviteLink(''); setDialog({ type: 'caregivers' });
    });
  }
  async function join(token: string) {
    await execute(async () => {
      const result = await acceptInvite(token);
      await tracker.refreshBabies(); updatePrefs({ babyId: result.baby });
      inviteToken.current = null; history.replaceState(null, '', location.pathname);
      setNotice('You are now a caregiver for this baby.');
    });
  }
  async function babySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const editing = dialog?.type === 'baby' ? dialog.baby : undefined;
    await execute(async () => {
      const payload = { name: String(form.get('name')).trim(), birthday: new Date(`${form.get('birthday')}T00:00:00`).toISOString(), owner: user.id };
      const result = editing ? await pb.collection('babies').update<Baby>(editing.id, payload) : await pb.collection('babies').create<Baby>(payload);
      await tracker.refreshBabies(); updatePrefs({ babyId: result.id }); setDialog(null);
      setNotice(editing ? 'Baby profile updated.' : 'Baby added. Ready to start logging.');
    });
  }
  async function exportRecords() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'BabySteps', baby, entries, exported: new Date().toISOString(), note: 'Device-only attachments are not included. Download them separately from milestones.' }, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `babysteps-${dayKey(new Date())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <><IonRefresher slot="fixed" disabled={!storageReady || !tracker.ready || Boolean(dialog)} onIonRefresh={event => {
    const refresher = event.detail;
    void tracker.sync().finally(() => refresher.complete());
  }}><IonRefresherContent pullingIcon={arrowDownOutline} pullingText="Pull to sync" refreshingSpinner="crescent" refreshingText="Syncing…" /></IonRefresher><div className="app" onClickCapture={event => {
    if (!dialog && event.target instanceof Element) {
      const button = event.target.closest('ion-button, ion-item');
      if (button instanceof HTMLElement) dialogTrigger.current = button;
    }
  }}>
    <header className="header">
      <div className="identity"><span className="avatar"><BabyIcon size={27} /></span><div><h1 tabIndex={-1} ref={heading}>{view === 'Home' ? baby?.name || 'BabySteps' : view === 'Logs' ? 'Baby logs' : view === 'Reports' ? 'Baby report' : 'More'}</h1><p>{baby ? `${view === 'Home' ? '' : `${baby.name} · `}${Math.max(0, Math.floor((now - Date.parse(baby.birthday)) / 604800000))} weeks old` : 'A calmer way to track little moments'}</p></div></div>
      <span className="sync-state" role="status">{tracker.syncing ? 'Syncing…' : tracker.queue.length ? `${tracker.queue.length} pending` : !tracker.online ? 'Offline' : tracker.error ? 'Sync unavailable' : 'Up to date'}</span>
    </header>
    {(error || tracker.error) && <div className="error" role="alert">{error || tracker.error}{error && <IonButton type="button" fill="outline" onClick={() => setError('')}><span className="button-content">Dismiss error</span></IonButton>}</div>}
    {!storageReady && <p className="error" role="alert">Device storage is unavailable. Logging is disabled to avoid losing changes.</p>}
    {inviteToken.current && <div className="card"><p>You have a caregiver invitation. Only accept links from someone you trust.</p><IonButton type="button" fill="solid" disabled={saving} className="primary" onClick={() => void join(inviteToken.current!)}><span className="button-content">Accept invitation</span></IonButton><IonButton type="button" fill="outline" onClick={() => { inviteToken.current = null; history.replaceState(null, '', location.pathname); setNotice('Invitation dismissed.'); }}><span className="button-content">Dismiss</span></IonButton></div>}
    {!baby && <div className="card empty"><h2>Welcome to BabySteps</h2><p>Add your baby or accept a caregiver invitation to start tracking. Your account has no sample logs.</p><IonButton type="button" fill="solid" className="primary" onClick={() => setDialog({ type: 'baby' })}><span className="button-content">Add your baby</span></IonButton><form onSubmit={e => { e.preventDefault(); const value = String(new FormData(e.currentTarget).get('token')); void join(value.trim()); }}><label>Invitation code<input name="token" required /></label><IonButton type="submit" fill="outline" disabled={saving}><span className="button-content">Join as caregiver</span></IonButton></form></div>}
    {baby && view === 'Home' && <div className="home">
      <section className="card feed-card">
        <div className="section-heading"><h2><Milk size={21} />{feedingMode === 'bottle' ? 'Bottle feed' : 'Breastfeeding'}</h2><IonButton type="button" fill="outline" disabled={Boolean(nursing)} onClick={() => setDialog({ type: 'feeding' })}><span className="button-content">Switch</span></IonButton></div>
        <p className="last-event">Last: {ago(last(e => ['bottle', 'nursing'].includes(e.kind)))}</p>
        {feedingMode === 'bottle' ? <form onSubmit={saveBottle}>
          <label htmlFor="amount" className="amount-label">Amount</label><div className="amount-row"><input id="amount" type="number" inputMode="decimal" min={prefs.unit === 'ml' ? 0.01 : 0.000001} max={prefs.unit === 'ml' ? 2000 : 2000 / OUNCE_ML} step="any" required value={bottleAmount.amount} onChange={e => bottleAmount.changeAmount(e.target.value)} /><div className="units">{(['ml', 'oz'] as const).map(u => <IonButton fill="outline" type="button" key={u} data-selected={prefs.unit === u ? 'true' : 'false'} aria-pressed={prefs.unit === u ? 'true' : 'false'} onClick={() => updatePrefs({ unit: u })}><span className="button-content">{u === 'ml' ? 'ml' : 'fl oz'}</span></IonButton>)}</div></div>
          <div className="presets">{(prefs.unit === 'ml' ? [60, 90, 120] : [2, 3, 4]).map(v => <IonButton fill="outline" type="button" data-selected={Number(bottleAmount.amount) === v ? 'true' : 'false'} aria-pressed={Number(bottleAmount.amount) === v ? 'true' : 'false'} key={v} onClick={() => bottleAmount.changeAmount(String(v))}><span className="button-content">{v} {prefs.unit === 'ml' ? 'ml' : 'fl oz'}</span></IonButton>)}</div>
          <IonButton type="submit" fill="solid" className="primary" disabled={saving || !storageReady}><span className="button-content"><Check size={20} />Save {bottleAmount.amount || '0'} {prefs.unit === 'ml' ? 'ml' : 'fl oz'} feed</span></IonButton>
          <div className="feed-footer"><details><summary>Milk type & notes</summary><label>Milk type<select value={milk} onChange={e => setMilk(e.target.value)}><option>Breast milk</option><option>Formula</option></select></label><label>Notes<textarea value={note} onChange={e => setNote(e.target.value)} maxLength={2000} /></label></details><IonButton fill="outline" type="button" onClick={() => setDialog({ type: 'past' })}><span className="button-content">Log earlier</span></IonButton></div>
        </form> : <>
          <div className="breast-clock">{clock(nursing ? timerValues(nursing, now).total : 0)}</div>
          <div className="breast-sides">{(['left', 'right'] as const).map(side => <IonButton type="button" fill="outline" key={side} data-selected={(nursing?.side || activeSide) === side ? 'true' : 'false'} aria-pressed={(nursing?.side || activeSide) === side ? 'true' : 'false'} onClick={() => nursing ? modifyTimer(nursing, side) : setActiveSide(side)}><span className="button-content">{side === 'left' ? 'Left' : 'Right'}<small>{clock(nursing ? timerValues(nursing, now)[side] : 0)}</small></span></IonButton>)}</div>
          <div className="breast-buttons">{nursing && <IonButton type="button" fill="outline" disabled={saving} onClick={() => modifyTimer(nursing, nursing.segmentStarted === null ? 'resume' : 'pause')}><span className="button-content">{nursing.segmentStarted === null ? 'Resume' : 'Pause'}</span></IonButton>}<IonButton type="button" fill="solid" className="primary" disabled={saving || !storageReady} onClick={() => nursing ? void finishTimer(nursing) : startTimer('nursing')}><span className="button-content">{nursing ? 'Finish & save feed' : `Start ${activeSide} side`}</span></IonButton></div>
          <div className="feed-footer"><p className="muted">{nursing ? nursing.segmentStarted === null ? 'Paused. Resume or finish.' : `Timing ${nursing.side} side.` : 'Choose a side, then start.'}</p><IonButton type="button" fill="outline" onClick={() => setDialog({ type: 'past' })}><span className="button-content">Log earlier</span></IonButton></div>
        </>}
      </section>
      <section className="card diaper-card">
        <h2><Droplets size={21} />Diaper change</h2>
        <div className="diaper-last"><p><span>Last wet:<strong>{ago(last(e => e.kind === 'diaper' && ['Wet', 'Both'].includes(e.category)))}</strong></span><span>Last dirty:<strong>{ago(last(e => e.kind === 'diaper' && ['Dirty', 'Both'].includes(e.category)))}</strong></span></p><IonButton type="button" fill="outline" onClick={() => openEntry('diaper', true)}><span className="button-content">Log earlier</span></IonButton></div>
        <div className="diaper-actions">{['Wet', 'Dirty', 'Both'].map(type => <IonButton type="button" fill="outline" key={type} disabled={saving || !storageReady} onClick={() => void saveDiaper(type)}><span className="button-content"><DiaperIcon type={type} />{type}</span></IonButton>)}</div>
      </section>
      <section className="home-shortcuts" aria-labelledby="quick-actions-heading">
        <div className="shortcut-grid">{visibleShortcuts.map(kind => kind === 'sleep' || kind === 'tummy' ? timerCard(kind) : kind === 'pumping' ? <form className="shortcut pumping" key={kind} onSubmit={savePumping}><h3>Pumping</h3><label>Pumping amount ({prefs.unit === 'ml' ? 'ml' : 'fl oz'})<input type="number" inputMode="decimal" min={prefs.unit === 'ml' ? 0.01 : 0.000001} max={prefs.unit === 'ml' ? 2000 : 2000 / OUNCE_ML} step="any" required value={pumpingAmount.amount} onChange={e => pumpingAmount.changeAmount(e.target.value)} /></label><IonButton type="submit" fill="outline" disabled={saving || !storageReady}><span className="button-content">Save pumping</span></IonButton></form> : <IonButton type="button" fill="outline" className={`shortcut ${kind}`} key={kind} onClick={() => openEntry(kind)}><span className="button-content"><Plus size={20} /><strong>{labels[kind]}</strong></span></IonButton>)}</div>
        <div className="section-heading"><h2 id="quick-actions-heading">Your quick actions</h2><IonButton type="button" fill="outline" onClick={() => setDialog({ type: 'shortcuts' })}><span className="button-content">Customize</span></IonButton></div>
      </section>
      <aside className="card companion"><h2>Today</h2><div className="today-overview"><strong>{entries.filter(e => ['bottle', 'nursing', 'solids'].includes(e.kind) && dayKey(new Date(e.time)) === dayKey(new Date())).length}<small>feeds</small></strong><strong>{entries.filter(e => e.kind === 'diaper' && dayKey(new Date(e.time)) === dayKey(new Date())).length}<small>changes</small></strong></div></aside>
      <Milestones entries={entries} user={user.id} babyName={baby.name} add={() => openEntry('milestone')} edit={entry => setDialog({ type: 'entry', entry, existing: true })} />
    </div>}
    {baby && view === 'Logs' && <section>
      <div className="logs-toolbar"><IonButton type="button" fill="outline" aria-label="Previous day" onClick={() => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() - 1); setDay(dayKey(d)); }}><span className="button-content"><ChevronLeft /></span></IonButton><label className="sr-only" htmlFor="log-date">Log date</label><input id="log-date" type="date" value={day} max={dayKey(new Date())} onChange={e => setDay(e.target.value)} /><IonButton type="button" fill="outline" aria-label="Next day" disabled={day === dayKey(new Date())} onClick={() => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + 1); setDay(dayKey(d)); }}><span className="button-content"><ChevronRight /></span></IonButton><IonButton type="button" fill="outline" onClick={() => setDay(dayKey(new Date()))}><span className="button-content">Today</span></IonButton></div>
      <label className="filter">Show<select value={filter} onChange={e => setFilter(e.target.value as Kind | '')}><option value="">All records</option>{Object.entries(labels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></label>
      <div className="section-heading"><p className="muted">Select a row to view or correct it.</p><IonButton type="button" fill="outline" onClick={() => setDialog({ type: 'past' })}><span className="button-content"><Plus size={18} />Add log</span></IonButton></div>
      <ul className="logs">{entries.filter(e => dayKey(new Date(e.time)) === day && (!filter || e.kind === filter)).sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).map(e => <li key={e.id}><IonItem button detail lines="none" onClick={() => setDialog({ type: 'entry', entry: e, existing: true })}><time slot="start">{new Date(e.time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time><IonLabel><strong>{entryTitle(e, prefs.unit)}</strong><small>{e.category}{e.note ? ' · Note' : ''}{tracker.queue.some(op => op.entry.id === e.id) ? ' · Pending sync' : ''}</small></IonLabel></IonItem></li>)}</ul>
      {!entries.some(e => dayKey(new Date(e.time)) === day && (!filter || e.kind === filter)) && <p className="card empty">No matching logs on this day.</p>}
    </section>}
    {baby && view === 'Reports' && <Reports entries={entries} unit={prefs.unit} now={now} />}
    {view === 'More' && <div className="more">
      <section className="card"><h2>Add a log</h2><div className="feature-grid">{Object.entries(labels).map(([kind, label]) => <IonButton type="button" fill="outline" key={kind} onClick={() => openEntry(kind as Kind)}><span className="button-content"><Plus size={18} />{label}</span></IonButton>)}</div></section>
      <section className="card"><h2>Babies & caregivers</h2><label>Current baby<select value={baby?.id || ''} onChange={e => updatePrefs({ babyId: e.target.value })}><option value="" disabled>Select a baby</option>{tracker.babies.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>{baby && <>{baby.owner === user.id && <IonItem button detail className="settings-row" onClick={() => setDialog({ type: 'baby', baby })}><IonLabel>Edit {baby.name}'s profile</IonLabel></IonItem>}<IonItem button detail className="settings-row" onClick={() => void loadCaregivers()}><IonLabel><Users size={19} />Caregiver access</IonLabel></IonItem></>}<IonItem button detail className="settings-row" onClick={() => setDialog({ type: 'baby' })}><IonLabel>Add a baby</IonLabel></IonItem><form onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); void join(String(data.get('token')).trim()); }}><label>Accept invitation code<input name="token" required /></label><IonButton type="submit" fill="outline" disabled={saving}><span className="button-content">Join baby</span></IonButton></form></section>
      <section className="card"><h2>Your preferences</h2><label>Appearance<select value={prefs.appearance} onChange={e => updatePrefs({ appearance: e.target.value as Preferences['appearance'] })}><option value="system">Follow system</option><option value="light">Light</option><option value="dark">Dark</option></select></label><label>Dark theme<select value={prefs.darkTheme} onChange={e => {
        const theme = e.target.value;
        if (theme === 'midnight' || theme === 'graphite' || theme === 'charcoal') updatePrefs({ darkTheme: theme });
      }}><option value="midnight">Harbor Midnight</option><option value="graphite">Graphite Indigo</option><option value="charcoal">Warm Charcoal</option></select></label><p className="muted">Used in dark mode. Choose Dark above to preview; your selection stays on this device for your account.</p><label>Default feeding<select value={prefs.feeding} onChange={e => updatePrefs({ feeding: e.target.value as Preferences['feeding'] })} disabled={Boolean(nursing)}><option value="bottle">Bottle</option><option value="nursing">Breastfeeding</option></select></label><label>Volume unit<select value={prefs.unit} onChange={e => updatePrefs({ unit: e.target.value as Preferences['unit'] })}><option value="ml">Milliliters</option><option value="oz">US fluid ounces</option></select></label><IonItem button detail className="settings-row" onClick={() => setDialog({ type: 'shortcuts' })}><IonLabel>Customize Home</IonLabel></IonItem></section>
      <section className="card"><h2>Your account</h2><p>{user.name} · {user.email}</p><IonItem button detail className="settings-row" onClick={() => void execute(async () => { await pb.collection('users').requestPasswordReset(user.email); setNotice('Password reset requested. Check your email; SMTP must be configured.'); })}><IonLabel>Send password reset email</IonLabel></IonItem><IonItem button detail className="settings-row" onClick={() => void execute(async () => { await pb.collection('users').requestVerification(user.email); setNotice('Verification email requested. SMTP must be configured.'); })}><IonLabel>{user.verified ? 'Email verified' : 'Verify email'}</IonLabel></IonItem><IonItem button detail className="settings-row" onClick={() => void exportRecords()}><IonLabel>Export selected baby's records (JSON)</IonLabel></IonItem><IonItem button detail className="settings-row" onClick={() => { if (!tracker.queue.length || confirm('Pending records will remain on this device for this account. Sign out?')) pb.authStore.clear(); }}><IonLabel>Sign out</IonLabel></IonItem></section>
      {!!tracker.queue.length && <section className="card"><h2>Pending sync</h2><p>Changes sync automatically when connected. Failed syncs are retried automatically. Discard only if a change should not reach the server.</p>{tracker.queue.map(op => <div className="pending-row" key={op.id}><span>{op.action}: {entryTitle(op.entry, prefs.unit)}</span><IonButton type="button" fill="outline" className="danger" onClick={() => { if (confirm('Discard this pending operation and reload from the server?')) void execute(() => tracker.discardPending(op.id)); }}><span className="button-content">Discard</span></IonButton></div>)}</section>}
      <section className="card"><h2>Private by design</h2><p>Records sync automatically to {new URL(backendUrl).host}. Your baby's owner and invited caregivers can read and correct logs. Local photo/video attachments are stored in this browser or app installation, not uploaded. Google Photos links sync; anyone with a shared link may have access under Google's sharing settings.</p><p>Offline logs and timers persist on this device. Clearing app/site data removes local media, unsynced records and preferences. Export important records and download attachments before clearing storage.</p><p>BabySteps records observations, not medical advice. Reminders, automatic predictions and growth percentiles are not enabled.</p></section>
    </div>}
    <nav className="bottom-nav" aria-label="Main navigation">{nav.map(({ view: v, icon: Icon }) => <IonButton type="button" fill="outline" key={v} data-selected={view === v ? 'true' : 'false'} aria-current={view === v ? 'page' : undefined} onClick={() => { setView(v); document.querySelector('ion-content')?.scrollToTop(0); }}><span className="button-content"><Icon size={22} /><span>{v}</span></span></IonButton>)}</nav>
    {(notice || undo) && <div className="snackbar" role="status"><span>{notice}</span>{undo && <IonButton type="button" fill="outline" disabled={saving} onClick={() => void undoLast()}><span className="button-content">Undo</span></IonButton>}<IonButton type="button" fill="outline" aria-label="Dismiss notification" onClick={() => { setNotice(''); setUndo(null); }}><span className="button-content"><X size={18} /></span></IonButton></div>}
    <IonModal isOpen={dialog !== null} onDidDismiss={() => {
      setDialog(null);
      const trigger = dialogTrigger.current;
      // Ionic removes the overlay focus trap after emitting didDismiss.
      queueMicrotask(() => {
        if (trigger?.isConnected) {
          const control = trigger.shadowRoot?.querySelector('button');
          if (control instanceof HTMLElement) control.focus({ preventScroll: true });
        }
      });
    }} className="dialog-modal">
      <IonContent><div className="dialog"><IonButton type="button" fill="outline" className="close-dialog" aria-label="Close dialog" onClick={() => setDialog(null)}><span className="button-content"><X /></span></IonButton>
        {error && <p role="alert" className="error">{error}</p>}
        {dialog?.type === 'entry' && <EntryForm key={dialog.entry.id} entry={dialog.entry} unit={prefs.unit} save={saveEntry} remove={dialog.existing ? () => removeEntry(dialog.entry) : undefined} cancel={() => setDialog(null)} />}
        {dialog?.type === 'baby' && <form className="entry-form" onSubmit={babySubmit}><h2>{dialog.baby ? 'Baby profile' : 'Add your baby'}</h2><label>Name<input name="name" defaultValue={dialog.baby?.name || ''} maxLength={100} required /></label><label>Birthday<input type="date" name="birthday" max={dayKey(new Date())} defaultValue={dialog.baby ? dayKey(new Date(dialog.baby.birthday)) : ''} required /></label><IonButton type="submit" fill="solid" className="primary" disabled={saving}><span className="button-content">{saving ? 'Saving…' : 'Save baby'}</span></IonButton>{dialog.baby?.owner === user.id && <IonButton fill="outline" type="button" className="danger" disabled={saving} onClick={() => {
          const editing = dialog.baby!;
          if (tracker.queue.some(op => op.entry.baby === editing.id) || timers.some(t => t.baby === editing.id)) { setError('Sync pending logs and finish active timers before deleting this baby.'); return; }
          if (confirm(`Permanently delete ${editing.name} and all synced records, memberships and invitations? This cannot be undone.`)) void execute(async () => { await pb.collection('babies').delete(editing.id); await tracker.refreshBabies(); updatePrefs({ babyId: '' }); setDialog(null); setNotice('Baby and server records deleted. Device-only attachments remain in device storage.'); });
        }}><span className="button-content">Delete baby and all records</span></IonButton>}</form>}
        {dialog?.type === 'feeding' && <><h2>Feeding type</h2><p className="muted">Switch for this feed, or remember it as your default.</p>{(['bottle', 'nursing'] as const).map(kind => <div key={kind} className="mode-choice"><IonButton type="button" fill="outline" onClick={() => { setFeedingOverride(kind); setDialog(null); }}><span className="button-content">{labels[kind]} this time</span></IonButton><IonButton type="button" fill="outline" onClick={() => { updatePrefs({ feeding: kind }); setFeedingOverride(null); setDialog(null); }}><span className="button-content">Make default</span></IonButton></div>)}</>}
        {dialog?.type === 'past' && <><h2>Log earlier</h2><div className="feature-grid">{Object.entries(labels).map(([kind, label]) => <IonButton type="button" fill="outline" key={kind} onClick={() => openEntry(kind as Kind, true)}><span className="button-content">{label}</span></IonButton>)}</div></>}
        {dialog?.type === 'shortcuts' && <form onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); updatePrefs({ shortcuts: shortcutKinds.filter(k => data.getAll('shortcut').includes(k)) }); setDialog(null); }}><h2>Customize Home</h2><p>Feeding and diapers stay up front. Choose your other quick actions. Active timers remain visible until saved.</p>{shortcutKinds.map(kind => <label key={kind} className="check-label"><input type="checkbox" name="shortcut" value={kind} defaultChecked={prefs.shortcuts.includes(kind)} />{labels[kind]}</label>)}<IonButton type="submit" fill="solid" className="primary"><span className="button-content">Save quick actions</span></IonButton></form>}
        {dialog?.type === 'caregivers' && baby && <><h2>Caregiver access</h2><p>{baby.name}'s owner {baby.owner === user.id ? `is you (${user.name})` : 'manages invitations and access'}.</p>{members.map(m => <div className="pending-row" key={m.id}><span>{m.name}{m.user === user.id ? ' (you)' : ''}</span><IonButton type="button" fill="outline" className="danger" disabled={saving} onClick={() => {
          if (confirm(`Remove ${m.name}'s access to this baby?`)) void execute(async () => { await pb.collection('memberships').delete(m.id); await tracker.refreshBabies(); setMembers(members.filter(v => v.id !== m.id)); if (m.user === user.id) setDialog(null); });
        }}><span className="button-content">{m.user === user.id ? 'Leave' : 'Remove'}</span></IonButton></div>)}
          {baby.owner === user.id && <><IonButton type="button" fill="solid" className="primary" disabled={saving} onClick={() => void execute(async () => {
            const result = await invite(baby.id); const url = new URL(location.href); url.search = ''; url.searchParams.set('invite', result.token); setInviteLink(url.toString()); setInvites(await getInvitations(baby.id));
          })}><span className="button-content">Create caregiver invitation</span></IonButton>{inviteLink && <><label>Share this one-use invitation link<input readOnly value={inviteLink} onFocus={e => e.target.select()} /></label><p className="muted">Expires in 7 days. Share directly with a trusted caregiver. For another device, use your deployed PWA address, not localhost.</p></>}
            {invites.map(i => <div className="pending-row" key={i.id}><span>Invitation expires {new Date(i.expires).toLocaleDateString()}</span><IonButton type="button" fill="outline" className="danger" onClick={() => void execute(async () => { await pb.collection('invitations').delete(i.id); setInvites(invites.filter(v => v.id !== i.id)); })}><span className="button-content">Revoke</span></IonButton></div>)}</>}
        </>}
      </div></IonContent>
    </IonModal>
  </div></>;
}
