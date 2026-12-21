import { useRef, useState } from 'react';

import type { Room } from '../lib/booking-preview';

export function RoomPhoto({ src, alt, lazy = false }: { src: string; alt: string; lazy?: boolean }) {
  const [failed, setFailed] = useState<string>();
  if (failed === src) return <span className="photo-unavailable">Photo unavailable</span>;
  return <img src={src} alt={alt} loading={lazy ? 'lazy' : 'eager'} onError={() => setFailed(src)} />;
}

export default function RoomGallery({ room }: { room: Room }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(0);
  const views = room.photos.slice(1);
  if (!views.length) return null;
  const label = (index: number) => room.listing?.captions[index + 1] || room.name + ' · Photo ' + (index + 2);
  return <div className="room-gallery">
    {views.map((photo, index) => (
      <button type="button" key={photo.thumbnail} aria-haspopup="dialog" onClick={() => {
        setSelected(index + 1);
        dialog.current?.showModal();
      }}>
        <RoomPhoto src={photo.thumbnail} alt={label(index)} lazy />
      </button>
    ))}
    <dialog ref={dialog} aria-label="Photo gallery" onClose={() => setSelected(0)}>
      {views[selected - 1] && <RoomPhoto src={views[selected - 1].gallery} alt={label(selected - 1)} />}
      <div className="row">
        <span>{room.listing?.captions[selected] && room.listing.captions[selected] + ' · '}{selected} / {views.length}</span>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  </div>;
}
