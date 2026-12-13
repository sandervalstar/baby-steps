import { IonButton } from '@ionic/react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Entry, Preferences } from './data';
import { labels, localTime, OUNCE_ML, validateEntry } from './data';

export default function EntryForm({ entry, unit, save, remove, cancel }: {
  entry: Entry; unit: Preferences['unit']; save: (entry: Entry, file: File | null, removeMedia: boolean) => Promise<void>;
  remove?: () => Promise<void>; cancel: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(localTime(Date.parse(entry.time)));
  const [removeMedia, setRemoveMedia] = useState(false);
  const kind = entry.kind;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const num = (key: string) => Number(form.get(key) || 0);
    const text = (key: string) => String(form.get(key) || '').trim();
    if (!Number.isFinite(Date.parse(time)) || Date.parse(time) > Date.now()) {
      setError('Choose a valid date and time that is not in the future.'); return;
    }
    const updated = { ...entry, time: new Date(time).toISOString(), note: text('note'), title: text('title') || entry.title,
      category: text('category') || entry.category, mediaLink: text('mediaLink'),
      amountMl: ['bottle', 'pumping'].includes(kind) ? num('amount') * (unit === 'ml' ? 1 : OUNCE_ML) : entry.amountMl,
      durationMs: ['sleep', 'tummy', 'activity'].includes(kind) ? num('duration') * 60000 : entry.durationMs,
      leftMs: kind === 'nursing' ? num('left') * 60000 : entry.leftMs,
      rightMs: kind === 'nursing' ? num('right') * 60000 : entry.rightMs,
      weightKg: num('weight'), lengthCm: num('length'), headCm: num('head'),
      temperatureC: num('temperature'), dose: num('dose'), doseUnit: text('doseUnit'),
    };
    if (kind === 'nursing') updated.durationMs = updated.leftMs + updated.rightMs;
    const validation = validateEntry(updated);
    if (validation) { setError(validation); return; }
    const upload = form.get('media');
    const file = upload instanceof File && upload.size ? upload : null;
    if (file && !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) {
      setError('Choose a JPG, PNG, WebP, GIF, AVIF photo or MP4, WebM, MOV video.'); return;
    }
    setBusy(true); setError('');
    try { await save(updated, file, removeMedia); }
    catch (e) { console.error('Could not save entry', e); setError(e instanceof Error ? e.message : 'Unable to save. Please retry.'); }
    finally { setBusy(false); }
  }
  const volume = unit === 'ml' ? entry.amountMl : entry.amountMl / OUNCE_ML;
  return <form onSubmit={submit} className="entry-form">
    <h2>{labels[kind]}</h2>
    <label>When<input type="datetime-local" value={time} onChange={e => setTime(e.target.value)} max={localTime()} required /></label>
    <div className="presets">{[30, 60, 120].map(minutes => <IonButton fill="outline" type="button" key={minutes} onClick={() => setTime(localTime(Date.now() - minutes * 60000))}><span className="button-content">{minutes < 60 ? '30 min' : `${minutes / 60} hour${minutes > 60 ? 's' : ''}`} ago</span></IonButton>)}</div>
    {['bottle', 'pumping'].includes(kind) && <label>Amount ({unit === 'ml' ? 'ml' : 'US fl oz'})<input name="amount" type="number" min="0.01" max={unit === 'ml' ? 2000 : 2000 / OUNCE_ML} step="any" defaultValue={volume || (unit === 'ml' ? 90 : 3)} required /></label>}
    {kind === 'bottle' && <label>Milk type<select name="category" defaultValue={entry.category || 'Breast milk'}><option>Breast milk</option><option>Formula</option></select></label>}
    {kind === 'diaper' && <label>Diaper type<select name="category" defaultValue={entry.category || 'Wet'}><option>Wet</option><option>Dirty</option><option>Both</option></select></label>}
    {kind === 'nursing' && <div className="field-pair"><label>Left (minutes)<input type="number" name="left" defaultValue={entry.leftMs / 60000} min="0" step="any" required /></label><label>Right (minutes)<input type="number" name="right" defaultValue={entry.rightMs / 60000} min="0" step="any" required /></label></div>}
    {['sleep', 'tummy', 'activity'].includes(kind) && <label>Duration (minutes)<input name="duration" type="number" defaultValue={entry.durationMs / 60000 || 10} min="0.01" max="10080" step="any" required /></label>}
    {['solids', 'medicine', 'vaccine', 'milestone', 'journal', 'activity'].includes(kind) && <label>{kind === 'solids' ? 'Food' : kind === 'medicine' ? 'Medicine name' : kind === 'vaccine' ? 'Vaccine name' : 'Title'}<input name="title" maxLength={200} defaultValue={entry.title} required /></label>}
    {kind === 'activity' && <label>Activity type<select name="category" defaultValue={entry.category || 'Play'}>{['Tummy time', 'Play', 'Walk', 'Bath', 'Other'].map(v => <option key={v}>{v}</option>)}</select></label>}
    {kind === 'growth' && <><div className="field-pair"><label>Weight (kg)<input type="number" name="weight" min="0" max="100" step="any" defaultValue={entry.weightKg || ''} /></label><label>Length (cm)<input type="number" name="length" min="0" max="250" step="any" defaultValue={entry.lengthCm || ''} /></label></div><label>Head circumference (cm)<input type="number" name="head" min="0" max="100" step="any" defaultValue={entry.headCm || ''} /></label></>}
    {kind === 'temperature' && <label>Temperature (°C)<input type="number" name="temperature" min="30" max="45" step="any" defaultValue={entry.temperatureC || 37} required /></label>}
    {kind === 'medicine' && <div className="field-pair"><label>Dose<input type="number" name="dose" min="0.01" max="10000" step="any" defaultValue={entry.dose || ''} required /></label><label>Unit<select name="doseUnit" defaultValue={entry.doseUnit || 'ml'}>{['ml', 'mg', 'drops', 'tablets'].map(v => <option key={v}>{v}</option>)}</select></label></div>}
    <label>Notes (optional)<textarea name="note" rows={3} maxLength={2000} defaultValue={entry.note} /></label>
    {kind === 'milestone' && <>
      <label>Photo or video (stays on this device)<input type="file" name="media" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime" /></label>
      <p className="muted">No app-imposed size limit. Device storage capacity applies. Files persist across reloads, but clearing site data removes them. They are not uploaded or synced.</p>
      {entry.hasLocalMedia && <label className="check-label"><input type="checkbox" checked={removeMedia} onChange={e => setRemoveMedia(e.target.checked)} />Remove the existing local attachment</label>}
      <label>Google Photos sharing link (optional)<input name="mediaLink" type="url" placeholder="https://photos.app.goo.gl/…" defaultValue={entry.mediaLink} /></label>
      <p className="muted">Only the link syncs. Both caregivers need access to the shared photo or album. Links open Google Photos; they are not embedded or fetched by BabySteps.</p>
    </>}
    {error && <p role="alert" className="error">{error}</p>}
    <IonButton fill="solid" className="primary" disabled={busy} type="submit"><span className="button-content">{busy ? 'Saving…' : 'Save record'}</span></IonButton>
    <div className="form-footer"><IonButton fill="outline" type="button" disabled={busy} onClick={cancel}><span className="button-content">Cancel</span></IonButton>{remove && <IonButton fill="outline" type="button" className="danger" disabled={busy} onClick={async () => {
      if (!confirm('Delete this record? You can undo immediately afterward.')) return;
      setBusy(true);
      try { await remove(); } catch (e) { console.error('Delete failed', e); setError(e instanceof Error ? e.message : 'Delete failed.'); } finally { setBusy(false); }
    }}><span className="button-content">Delete record</span></IonButton>}</div>
  </form>;
}
