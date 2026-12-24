import { IonButton } from '@ionic/react';
import { useState } from 'react';
import { average, durationLabel, numberLabel, reportDays, reportHours, reportWindow, volumeLabel } from './data';
import type { Entry, Metric, Preferences, ReportDay } from './data';

const metrics: { key: Metric; label: string }[] = [
  { key: 'bottles', label: 'Bottle intake' }, { key: 'feeds', label: 'Feeds' },
  { key: 'diapers', label: 'Diaper changes' }, { key: 'sleep', label: 'Sleep' }, { key: 'tummy', label: 'Tummy time' },
];
export default function Reports({ entries, unit, now }: { entries: Entry[]; unit: Preferences['unit']; now: number }) {
  const [period, setPeriod] = useState(8);
  const [metric, setMetric] = useState<Metric>('bottles');
  const hourly = period === 1;
  const days = hourly ? reportHours(entries, now) : reportDays(entries, period, now);
  const total = hourly ? reportWindow(entries, now - 24 * 3600000, now, true) : null;
  const completed = total ? [total] : days.filter(d => !d.partial);
  const bottleCount = completed.reduce((sum, d) => sum + d.bottleCount, 0);
  const perBottle = bottleCount ? completed.reduce((sum, d) => sum + (d.bottles ?? 0), 0) / bottleCount : null;
  const diaperDays = completed.filter(d => d.diapers !== null);
  const categoryAverage = (key: 'wet' | 'dirty') => diaperDays.length ? numberLabel(diaperDays.reduce((sum, d) => sum + d[key] + d.mixed, 0) / diaperDays.length) : '—';
  const format = (key: Metric, n: number | null) => n === null ? '—' : key === 'bottles' ? volumeLabel(n, unit)
    : key === 'sleep' ? `${numberLabel(n / 3600000)} h` : key === 'tummy' ? `${numberLabel(n / 60000)} min`
    : `${numberLabel(n)} ${key === 'feeds' ? 'feeds' : 'changes'}`;
  const short = (n: number) => numberLabel(metric === 'bottles' ? unit === 'ml' ? n : n / 29.5735295625 : metric === 'sleep' ? n / 3600000 : metric === 'tummy' ? n / 60000 : n);
  const max = Math.max(1, ...days.map(d => d[metric] ?? 0));
  const categories: { key: 'milk' | 'solids' | 'wet' | 'dirty' | 'mixed'; label: string }[] = metric === 'feeds'
    ? [{ key: 'milk', label: 'Milk' }, { key: 'solids', label: 'Solids' }]
    : metric === 'diapers' ? [{ key: 'wet', label: 'Wet only' }, { key: 'dirty', label: 'Dirty only' }, { key: 'mixed', label: 'Mixed' }] : [];
  const date = (d: ReportDay) => new Date(d.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const dateTime = (time: number) => new Date(time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const hourLabel = (time: number) => new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return <section aria-label="Baby reports">
    <div className="periods" aria-label="Report period">{[{ n: 1, label: 'Last 24h' }, { n: 8, label: '7 days' }, { n: 31, label: '30 days' }].map(p =>
      <IonButton type="button" fill="outline" key={p.n} data-selected={period === p.n ? 'true' : 'false'} aria-pressed={period === p.n ? 'true' : 'false'} onClick={() => setPeriod(p.n)}><span className="button-content">{p.label}</span></IonButton>)}</div>
    <p className="muted report-window">{hourly ? `${dateTime(now - 24 * 3600000)} – ${dateTime(now)}` : `${date(days[0])} – ${date(days.at(-1)!)} · ${period - 1} complete days + today`}</p>
    <div className="average-grid">{metrics.map(({ key, label }) => {
      const value = total ? total[key] : average(days, key);
      return <IonButton type="button" fill="outline" key={key} className={`average-card ${key}`} data-selected={metric === key ? 'true' : 'false'} aria-pressed={metric === key ? 'true' : 'false'} onClick={() => setMetric(key)}><span className="button-content">
        <span>{label}</span><small>{hourly ? 'Last 24 hours' : 'Average / day'}</small><strong>{format(key, value)}</strong>
        {key === 'feeds' && <small>{perBottle === null ? '—' : volumeLabel(perBottle, unit)} / bottle feed</small>}
        {key === 'diapers' && <small>{categoryAverage('wet')} wet · {categoryAverage('dirty')} dirty{hourly ? '' : ' / day'}</small>}
        {!hourly && <small>Last {period - 1} complete days</small>}
      </span></IonButton>;
    })}</div>
    <article className="card chart">
      <h2>{metrics.find(m => m.key === metric)!.label} by {hourly ? 'hour' : 'day'}</h2>
      <p className="muted">{metric === 'bottles' ? unit === 'ml' ? 'ml' : 'US fl oz' : metric === 'sleep' ? 'Hours' : metric === 'tummy' ? 'Minutes' : metric === 'feeds' ? 'Feeds' : 'Changes'} · {hourly ? 'Each bar is one hour' : 'Dates shown as day of month'}</p>
      {!!categories.length && <div className="legend">{categories.map(c => <span key={c.key}><i className={c.key} />{c.label}</span>)}</div>}
      <div className={`bars ${period === 31 ? 'month' : ''} ${hourly ? 'hours' : ''}`} style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))` }}>
        {days.map((day, i) => {
          const value = day[metric];
          const show = period <= 8 || i === period - 1 || (i % 7 === 0 && i < period - 4);
          const showHour = i % 8 === 0 || i === 23;
          const detail = categories.map(c => `${c.label}: ${day[c.key]}`).join(', ');
          return <div className="day-bar" key={day.start} role="img" aria-label={`${hourly ? `${dateTime(day.start)} – ${dateTime(day.start + 3600000)}` : date(day)}: ${value === null ? 'No logs' : format(metric, value)}${detail ? `; ${detail}` : ''}${day.partial ? '; today so far' : ''}`}>
            <span className="bar-value">{hourly ? <span>{value === null ? '—' : short(value)}</span> : show ? value === null ? '—' : short(value) : '\u00a0'}</span>
            <span className="bar-track">{value === null ? !hourly && <span className="muted">—</span> :
              <span className={`bar-fill ${metric} ${categories.length ? 'stacked' : ''} ${day.partial ? 'partial' : ''}`} style={{ height: `${value / max * 100}%` }}>
                {categories.map(c => <span className={`segment ${c.key}`} key={c.key} style={{ height: `${value ? day[c.key] / value * 100 : 0}%` }} />)}
              </span>}</span>
            <span className="bar-date">{hourly ? showHour ? hourLabel(day.start) : '' : show ? new Date(day.start).getDate() : '\u00a0'}</span>
          </div>;
        })}
      </div>
      {hourly && <details className="hourly-details"><summary>Hourly details</summary><table><thead><tr><th scope="col">Time</th><th scope="col">{metrics.find(m => m.key === metric)!.label}</th></tr></thead><tbody>{days.map(day => <tr key={day.start}><td>{dateTime(day.start)} – {dateTime(day.start + 3600000)}</td><td>{day[metric] === null ? 'No logs' : format(metric, day[metric])}{categories.length > 0 && ` (${categories.map(c => `${c.label}: ${day[c.key]}`).join(', ')})`}</td></tr>)}</tbody></table></details>}
      {metric === 'feeds' && <p className="muted">Milk includes bottles & breastfeeding. Solids counts logged meals.</p>}
      {metric === 'diapers' && <p className="muted">Mixed means wet & dirty together, counted as one change.</p>}
      {metric === 'tummy' && <p className="muted">Includes timed tummy time and activities marked Tummy time.</p>}
    </article>
    <details className="card"><summary>How averages are calculated</summary>
      <p>Only completed calendar days with relevant logs are averaged. Missing logs are not treated as zero. Today is excluded from averages. Sleep and tummy time spanning midnight are split between days. Wet and dirty averages both include mixed changes. Milk per bottle is volume divided by bottle count.</p>
      <p>Last 24 hours shows totals, not daily averages. Sleep and tummy time are split at the window and hourly boundaries; ongoing timers are included after they are saved.</p>
      <p>No predictions or medical advice are generated. Logged sleep: {durationLabel(entries.filter(e => e.kind === 'sleep').reduce((n, e) => n + e.durationMs, 0))}.</p>
    </details>
  </section>;
}
