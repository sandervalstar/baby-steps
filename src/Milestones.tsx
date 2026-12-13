import { IonButton } from '@ionic/react';
import { useEffect, useState } from 'react';
import { Download, ExternalLink, Plus } from 'lucide-react';
import type { Entry } from './data';
import { mediaStore } from './local';

function Media({ entry, user }: { entry: Entry; user: string }) {
  const [media, setMedia] = useState<{ url: string; type: string; name: string } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let url = '';
    setMedia(null); setError('');
    mediaStore(user, entry.id).then(value => {
      if (value && !disposed) {
        url = URL.createObjectURL(value.blob);
        setMedia({ url, type: value.type, name: value.name });
      }
    }).catch(e => { console.error('Local milestone media failed', e); if (!disposed) setError('This device could not load the attachment.'); });
    return () => { disposed = true; if (url) URL.revokeObjectURL(url); };
  }, [entry.id, entry.hasLocalMedia, entry.mediaRevision, user]);
  return <>
    {media && (media.type.startsWith('video/') ? <video src={media.url} controls playsInline preload="metadata" onError={() => setError('This browser cannot play the video. Download it to play in another app.')} /> : <img src={media.url} alt={entry.title} onError={() => setError('This browser cannot display the photo. Download it to view elsewhere.')} />)}
    {media && <a className="media-download" href={media.url} download={media.name}><Download size={16} />Download local attachment</a>}
    {!media && entry.hasLocalMedia && !error && <p className="local-placeholder">Photo/video is stored on the device where it was added.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {entry.mediaLink && <a className="photos-link" href={entry.mediaLink} target="_blank" rel="noopener noreferrer"><ExternalLink size={18} />View in Google Photos</a>}
  </>;
}
export default function Milestones({ entries, user, babyName, add, edit }: {
  entries: Entry[]; user: string; babyName: string; add: () => void; edit: (entry: Entry) => void;
}) {
  const milestones = entries.filter(e => e.kind === 'milestone').sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || b.id.localeCompare(a.id));
  return <section className="milestones" aria-label="Milestones">
    <div className="section-heading"><h2>Little milestones</h2><IonButton type="button" fill="outline" onClick={add}><span className="button-content"><Plus size={18} />Add milestone</span></IonButton></div>
    {!milestones.length && <div className="card empty">First smiles, new discoveries, little victories. Add a milestone to start your private timeline.</div>}
    <ol>{milestones.map(entry => <li className="milestone-post" key={entry.id}>
      <div className="post-heading"><span className="avatar" aria-hidden="true">{babyName[0]}</span><div><strong>{babyName}</strong><time dateTime={entry.time}>{new Date(entry.time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></div><IonButton type="button" fill="outline" onClick={() => edit(entry)} aria-label={`Edit milestone: ${entry.title}`}><span className="button-content">Edit</span></IonButton></div>
      {(entry.hasLocalMedia || entry.mediaLink) && <Media entry={entry} user={user} />}
      <div className="post-body"><h3>{entry.title}</h3>{entry.note && <p>{entry.note}</p>}</div>
    </li>)}</ol>
  </section>;
}
