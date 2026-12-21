'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react/button';
import { Modal } from '@heroui/react/modal';
import { ProgressBar } from '@heroui/react/progress-bar';
import { maxPhotos } from '../../../../../supabase/functions/_shared/demo/photos';
import { useReservationPreview } from '../reservations/reservation-preview';
import { photoUrl, uploadPhoto } from './upload';
import s from './space-photos.module.css';

type Photo = {
  key: string;
  id?: string;
  thumbnail?: string;
  gallery?: string;
  file?: File;
  progress?: number;
  error?: string;
};

export function useSpacePhotos(initial: string[] = []) {
  const { previewId } = useReservationPreview();
  const [photos, set] = useState<Photo[]>(() => initial.map(id => ({ key: id, id })));
  const urls = useRef(new Set<string>());
  const next = photos.find(photo => photo.file && !photo.error);
  const key = next?.key;
  const file = next?.file;

  useEffect(() => {
    const allocated = urls.current;
    return () => allocated.forEach(url => URL.revokeObjectURL(url));
  }, []);

  // One worker and upload at a time, even if staff select ten large originals.
  useEffect(() => {
    if (!key || !file) return;
    const controller = new AbortController();
    function patch(values: Partial<Photo>) {
      set(items => items.map(item => item.key === key ? { ...item, ...values } : item));
    }
    patch({ progress: 1 });
    uploadPhoto(file, previewId, progress => patch({ progress }), controller.signal).then(result => {
      if (controller.signal.aborted) {
        URL.revokeObjectURL(result.thumbnail);
        URL.revokeObjectURL(result.gallery);
        return;
      }
      urls.current.add(result.thumbnail);
      urls.current.add(result.gallery);
      patch({ ...result, file: undefined, progress: undefined });
    }).catch(error => {
      if (!controller.signal.aborted) patch({ error: error.message, progress: undefined });
    });
    return () => controller.abort();
  }, [file, key, previewId]);

  const ids = photos.flatMap(photo => photo.id ? [photo.id] : []);
  const problem = next ? 'Wait for photo uploads to finish.' :
    photos.some(photo => photo.error) ? 'Retry or dismiss the failed photos.' : undefined;
  return { photos, set, ids, problem, changed: !!problem || ids.join() !== initial.join() };
}

type Gallery = ReturnType<typeof useSpacePhotos>;

export function PhotoButton({ photo, label, small = false, album, print = false }: {
  photo: Photo; label: string; small?: boolean; album?: string[]; print?: boolean;
}) {
  const { previewId } = useReservationPreview();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const current = album?.[index] ?? photo.id;
  const [missing, setMissing] = useState<string>();
  const src = photo.thumbnail ?? photoUrl(previewId, photo.id);
  return <>
    <Button type="button" variant="outline" className={print ? s.print : small ? s.cover : s.arch}
      aria-label={'View ' + label + (album ? ' photos' : '')} onPress={() => { setIndex(0); setOpen(true); }}>
      {missing === src ? 'Photo' : <img alt="" loading="lazy" src={src} onError={() => setMissing(src)} draggable={false} />}
    </Button>
    {open && <Modal.Backdrop isOpen onOpenChange={setOpen}>
      <Modal.Container size="lg">
        <Modal.Dialog>
          <Modal.Header><Modal.Heading>{label}</Modal.Heading><Modal.CloseTrigger /></Modal.Header>
          <Modal.Body>
            <img className={s.full} src={photo.gallery ?? photoUrl(previewId, current, 'gallery')} alt={album ? 'Space photo ' + (index + 1) : label} />
          </Modal.Body>
          {album && album.length > 1 && <Modal.Footer className={s.heading}>
            <Button type="button" size="sm" variant="outline" onPress={() => setIndex((index + album.length - 1) % album.length)}>Previous</Button>
            <span aria-live="polite">{index + 1} / {album.length}</span>
            <Button type="button" size="sm" variant="outline" onPress={() => setIndex((index + 1) % album.length)}>Next</Button>
          </Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>}
  </>;
}

export function SpaceName({ name, photoIds, children }: { name: string; photoIds?: string[]; children?: React.ReactNode }) {
  const cover = photoIds?.[0];
  return <span className={s.name}>
    {cover && <PhotoButton key={photoIds?.join()} small album={photoIds} photo={{ id: cover, key: cover }} label={name} />}
    <span className={s.labels}><strong>{name}</strong>{children}</span>
  </span>;
}

export function PhotoReview({ photos }: { photos: Photo[] }) {
  return photos.length > 0 && <div className={s.strip}>{photos.map((photo, index) =>
    <PhotoButton key={photo.key} small photo={photo} label={index ? 'Photo ' + (index + 1) : 'Cover photo'} />
  )}</div>;
}

export function PhotoEditor({ gallery, single = false }: { gallery: Gallery; single?: boolean }) {
  const limit = single ? 1 : maxPhotos;
  const { photos, set } = gallery;
  const input = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [hover, setHover] = useState(false);
  function choose(key?: string) {
    replacing.current = key;
    if (input.current) {
      input.current.multiple = !single && !key;
      input.current.click();
    }
  }
  function add(files: FileList, replace?: string) {
    if (!files.length) return;
    if (!replace && photos.length + files.length > limit) {
      setMessage(single ? 'Choose one activity photo.' : `Choose up to ${maxPhotos - photos.length} more photos.`);
      return;
    }
    setMessage('');
    if (replace) {
      const file = files[0];
      set(items => items.map(item => item.key === replace ? { ...item, file, error: undefined } : item));
    } else {
      const additions = Array.from(files, file => ({ key: crypto.randomUUID(), file }));
      set(items => [...items, ...additions]);
    }
  }
  function move(key: string, target: number) {
    set(items => {
      const copy = [...items];
      const index = copy.findIndex(item => item.key === key);
      if (index < 0) return items;
      copy.splice(target, 0, ...copy.splice(index, 1));
      return copy;
    });
  }
  function remove(key: string) {
    setMessage('');
    set(items => items.filter(item => item.key !== key));
  }

  return <section className={s.section} aria-label={single ? 'Activity photo' : 'Space photos'}>
    <div className={s.heading}><h3>{single ? 'Activity photo (optional)' : 'Photos'}</h3>{!single && <span>{photos.length} / {limit}</span>}</div>
    <input ref={input} hidden type="file" aria-label={single ? 'Select activity photo' : 'Select space photos'} multiple={!single}
      accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
      onChange={event => {
        if (event.target.files) add(event.target.files, replacing.current);
        event.target.value = '';
      }} />
    {photos.length < limit && <div className={s.drop} data-hover={hover}
      onDragOver={event => { event.preventDefault(); setHover(true); }} onDragLeave={() => setHover(false)}
      onDrop={event => { event.preventDefault(); setHover(false); add(event.dataTransfer.files); }}>
      <Button type="button" variant="outline" onPress={() => choose()}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6" />
        </svg>{single ? 'Upload photo' : 'Upload photos'}
      </Button>
      <span>Or drop {single ? 'one photo' : 'photos'} here. JPEG, PNG, WebP or HEIC up to 25 MB.</span>
    </div>}
    {message && <p role="alert" className={s.error}>{message}</p>}
    {!single && !!photos.length && <p className={s.hint}>The first photo is the cover. Drag photos or use the arrows to reorder.</p>}
    {photos.map((item, index) => {
      const n = index + 1;
      return <div key={item.key} className={s.row} draggable={!single && !item.file}
        onDragStart={event => event.dataTransfer.setData('application/x-space-photo', item.key)}
        onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault();
          const key = event.dataTransfer.getData('application/x-space-photo');
          if (key) move(key, index);
          else add(event.dataTransfer.files, single ? item.key : undefined);
        }}>
        {item.id ? <PhotoButton print={single} key={item.id} photo={item} label={'Photo ' + n} /> : <div className={s.placeholder}>{n}</div>}
        <div className={s.info}>
          <div className={s.heading}>
            <strong>{index ? 'Photo ' + n : 'Cover photo'}</strong>
            {!item.file && photos.length > 1 && <div className={s.actions}>
              <Button type="button" variant="outline" size="sm" isIconOnly isDisabled={!index}
                aria-label={'Move photo ' + n + ' up'} onPress={() => move(item.key, index - 1)}>↑</Button>
              <Button type="button" variant="outline" size="sm" isIconOnly isDisabled={n === photos.length}
                aria-label={'Move photo ' + n + ' down'} onPress={() => move(item.key, index + 1)}>↓</Button>
            </div>}
          </div>
          {item.file ? <>
            <span className={s.filename}>{item.file.name}</span>
            {item.error ? <p role="alert" className={s.error}>{item.error}</p> : <>
              <span role="status">{!item.progress ? 'Queued' : item.progress < 60 ? 'Optimizing…' : 'Uploading…'}</span>
              <ProgressBar aria-label={'Photo ' + n + ' progress'} value={item.progress ?? 0}>
                <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
              </ProgressBar>
            </>}
            <div className={s.actions}>
              {item.error && <Button type="button" size="sm" variant="outline" onPress={() =>
                set(items => items.map(photo => photo === item ? { ...photo, error: undefined } : photo))}>Retry</Button>}
              <Button type="button" size="sm" variant="outline" onPress={() => item.id
                ? set(items => items.map(photo => photo === item ? { ...photo, error: undefined, file: undefined, progress: undefined } : photo))
                : remove(item.key)}>{item.id ? 'Keep original' : 'Dismiss'}</Button>
            </div>
          </> : <div className={s.actions}>
            {!!index && <Button type="button" variant="outline" size="sm" onPress={() => move(item.key, 0)}>Set cover</Button>}
            <Button type="button" variant="outline" size="sm" onPress={() => choose(item.key)}>Replace</Button>
            <Button type="button" variant="outline" size="sm" onPress={() => remove(item.key)}>Remove</Button>
          </div>}
        </div>
      </div>;
    })}
  </section>;
}
