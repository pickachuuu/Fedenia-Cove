import { useRef, useState } from 'react';

import type { Room } from '../lib/booking-preview';

export function RoomPhoto({ src, alt, lazy = false }: { src: string; alt: string; lazy?: boolean }) {
  const [failed, setFailed] = useState<string>();
  if (failed === src) return <span className="photo-unavailable">Photo unavailable</span>;
  return <img src={src} alt={alt} loading={lazy ? 'lazy' : 'eager'} onError={() => setFailed(src)} />;
}

export default function RoomGallery({ room, prints = false }: { room: Room; prints?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(0);
  const views = room.photos.slice(1);
  if (!views.length) return null;
  const previews = prints ? views.slice(0, 3) : views;
  const remaining = views.length - previews.length;
  const move = (delta: number) => setSelected(current => (current - 1 + delta + views.length) % views.length + 1);
  const label = (index: number) => room.listing?.captions[index + 1] || room.name + ' · Photo ' + (index + 2);
  return <div className="room-gallery">
    {previews.map((photo, index) => (
      <button type="button" className={prints ? 'photo-print' : undefined} key={photo.thumbnail} aria-haspopup="dialog" onClick={() => {
        setSelected(index + 1);
        dialog.current?.showModal();
      }}>
        <RoomPhoto src={photo.thumbnail} alt={label(index)} lazy />
        {remaining > 0 && index === previews.length - 1 && <span className="more-photos">+{remaining}</span>}
      </button>
    ))}
    <dialog ref={dialog} aria-label="Photo gallery" onClose={() => setSelected(0)} onKeyDown={event => {
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'ArrowRight') move(1);
    }}>
      {views[selected - 1] && <RoomPhoto src={views[selected - 1].gallery} alt={label(selected - 1)} />}
      <div className="row">
        {views.length > 1 && <button type="button" aria-label="Previous photo" onClick={() => move(-1)}>←</button>}
        <span aria-live="polite">{room.listing?.captions[selected] && room.listing.captions[selected] + ' · '}{selected} / {views.length}</span>
        {views.length > 1 && <button type="button" aria-label="Next photo" onClick={() => move(1)}>→</button>}
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  </div>;
}
