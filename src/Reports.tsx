import { IonButton } from '@ionic/react';
import { useState } from 'react';
import { average, durationLabel, numberLabel, reportDays, volumeLabel } from './data';
import type { Entry, Metric, Preferences, ReportDay } from './data';

const metrics: { key: Metric; label: string }[] = [
  { key: 'bottles', label: 'Bottle intake' }, { key: 'feeds', label: 'Feeds' },
  { key: 'diapers', label: 'Diaper changes' }, { key: 'sleep', label: 'Sleep' }, { key: 'tummy', label: 'Tummy time' },
];
export default function Reports({ entries, unit }: { entries: Entry[]; unit: Preferences['unit'] }) {
  const [period, setPeriod] = useState(8);
  const [metric, setMetric] = useState<Metric>('bottles');
  const days = reportDays(entries, period);
  const completed = days.filter(d => !d.partial);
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
  return <section aria-label="Baby reports">
    <div className="periods" aria-label="Report period">{[{ n: 1, label: 'Today' }, { n: 8, label: '7 days' }, { n: 31, label: '30 days' }].map(p =>
      <IonButton type="button" fill="outline" key={p.n} data-selected={period === p.n ? 'true' : 'false'} aria-pressed={period === p.n ? 'true' : 'false'} onClick={() => setPeriod(p.n)}><span className="button-content">{p.label}</span></IonButton>)}</div>
    <p className="muted report-window">{date(days[0])} – {date(days.at(-1)!)}{period > 1 ? ` · ${period - 1} complete days + today` : ' · Today so far'}</p>
    <div className="average-grid">{metrics.map(({ key, label }) => {
      const value = average(days, key);
      return <IonButton type="button" fill="outline" key={key} className={`average-card ${key}`} data-selected={metric === key ? 'true' : 'false'} aria-pressed={metric === key ? 'true' : 'false'} onClick={() => setMetric(key)}><span className="button-content">
        <span>{label}</span><small>Average / day</small><strong>{format(key, value)}</strong>
        {key === 'feeds' && <small>{perBottle === null ? '—' : volumeLabel(perBottle, unit)} / bottle feed</small>}
        {key === 'diapers' && <small>{categoryAverage('wet')} wet · {categoryAverage('dirty')} dirty / day</small>}
        <small>{period === 1 ? 'No complete days yet' : `Last ${period - 1} complete days`}</small>
      </span></IonButton>;
    })}</div>
    <article className="card chart">
      <h2>{metrics.find(m => m.key === metric)!.label} by day</h2>
      <p className="muted">{metric === 'bottles' ? unit === 'ml' ? 'ml' : 'US fl oz' : metric === 'sleep' ? 'Hours' : metric === 'tummy' ? 'Minutes' : metric === 'feeds' ? 'Feeds' : 'Changes'} · Dates shown as day of month</p>
      {!!categories.length && <div className="legend">{categories.map(c => <span key={c.key}><i className={c.key} />{c.label}</span>)}</div>}
      <div className={`bars ${period === 31 ? 'month' : ''}`} style={{ gridTemplateColumns: `repeat(${period}, minmax(0,1fr))` }}>
        {days.map((day, i) => {
          const value = day[metric];
          const show = period <= 8 || i === period - 1 || (i % 7 === 0 && i < period - 4);
          const detail = categories.map(c => `${c.label}: ${day[c.key]}`).join(', ');
          return <div className="day-bar" key={day.start} role="img" aria-label={`${date(day)}: ${value === null ? 'No logs' : format(metric, value)}${detail ? `; ${detail}` : ''}${day.partial ? '; today so far' : ''}`}>
            <span className="bar-value">{show ? value === null ? '—' : short(value) : '\u00a0'}</span>
            <span className="bar-track">{value === null ? <span className="muted">—</span> :
              <span className={`bar-fill ${metric} ${categories.length ? 'stacked' : ''} ${day.partial ? 'partial' : ''}`} style={{ height: `${value / max * 100}%` }}>
                {categories.map(c => <span className={`segment ${c.key}`} key={c.key} style={{ height: `${value ? day[c.key] / value * 100 : 0}%` }} />)}
              </span>}</span>
            <span className="bar-date">{show ? new Date(day.start).getDate() : '\u00a0'}</span>
          </div>;
        })}
      </div>
      {metric === 'feeds' && <p className="muted">Milk includes bottles & breastfeeding. Solids counts logged meals.</p>}
      {metric === 'diapers' && <p className="muted">Mixed means wet & dirty together, counted as one change.</p>}
      {metric === 'tummy' && <p className="muted">Includes timed tummy time and activities marked Tummy time.</p>}
    </article>
    <details className="card"><summary>How averages are calculated</summary>
      <p>Only completed calendar days with relevant logs are averaged. Missing logs are not treated as zero. Today is excluded from averages. Sleep and tummy time spanning midnight are split between days. Wet and dirty averages both include mixed changes. Milk per bottle is volume divided by bottle count.</p>
      <p>No predictions or medical advice are generated. Logged sleep: {durationLabel(entries.filter(e => e.kind === 'sleep').reduce((n, e) => n + e.durationMs, 0))}.</p>
    </details>
  </section>;
}
