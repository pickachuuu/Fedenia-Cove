import { variants, type PhotoSize } from '../../../../../supabase/functions/_shared/demo/photos';

export function photoUrl(preview: string | null, id?: string, size: PhotoSize = 'thumbnail') {
  const query = new URLSearchParams();
  if (preview) query.set('preview', preview);
  if (id) {
    query.set('id', id);
    query.set('size', size);
  }
  return '/api/space-photos?' + query;
}

type Progress = (value: number) => void;
type Files = Record<PhotoSize, Blob>;

function optimize(file: File, progress: Progress, signal: AbortSignal) {
  return new Promise<Files>((resolve, reject) => {
    const worker = new Worker(new URL('./optimize.worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => stop('Processing timed out. Try a smaller photo.'), 90000);
    const cancel = () => stop('Cancelled');
    function stop(error?: string) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (error) reject(new Error(error));
    }
    signal.addEventListener('abort', cancel);
    worker.onerror = () => stop('Optimizer unavailable. Reload and try again.');
    worker.onmessage = ({ data }) => {
      if (data.progress) return progress(data.progress);
      stop(data.error);
      if (data.files) resolve(data.files);
    };
    worker.postMessage(file);
  });
}

export async function uploadPhoto(file: File, preview: string | null, progress: Progress, signal: AbortSignal) {
  if (!file.size || file.size > 25_000_000) throw new Error('Select a photo up to 25 MB.');
  const files = await optimize(file, progress, signal);
  signal.throwIfAborted();
  const body = new FormData();
  for (const size of variants) body.append(size, files[size], size + '.webp');
  progress(60);
  const id = await new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const cancel = () => xhr.abort();
    xhr.open('POST', photoUrl(preview));
    xhr.responseType = 'json';
    xhr.timeout = 90000;
    signal.addEventListener('abort', cancel);
    xhr.onloadend = () => signal.removeEventListener('abort', cancel);
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) progress(60 + Math.round(35 * event.loaded / event.total));
    };
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response?.id) resolve(xhr.response.id);
      else reject(new Error(xhr.response?.error || 'Upload failed. Please retry.'));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(new Error('Upload interrupted. Please retry.'));
    xhr.send(body);
  });
  return { id, thumbnail: URL.createObjectURL(files.thumbnail), gallery: URL.createObjectURL(files.gallery) };
}
