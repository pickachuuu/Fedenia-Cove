import { bookingClosed } from './booking-access';
import { conceptSpaces } from './concept-spaces';
import { addDays, manilaToday, type Visit, type Room, type Listing } from './booking-preview';

export type Space = Pick<Room, 'id' | 'name' | 'photos' | 'sleeps'> & Partial<Pick<Room, 'minimum' | 'start' | 'end' | 'visit'>> & { listing: Listing; overnight: boolean; dayUse: boolean; dayHours?: Visit };

const url = import.meta.env.PUBLIC_SUPABASE_URL;
const cacheKey = 'cove:spaces:v2:' + url;
// Reuse recent public details during rapid navigation. Older snapshots
// can still render while staff edits are checked in the background.
const freshFor = 30_000;
const maxAge = 5 * 60_000;

// Only public display data crosses pages. Booking prices and inventory stay live.
export function rememberSpaces(options: Room[], maintenance?: string, visits: Room[] = []): Space[] {
  const dayRooms = new Map(visits.map(room => [room.id, room]));
  const spacesById = new Map(options.map(room => [room.id, room]));
  for (const [id, room] of dayRooms) {
    if (!spacesById.has(id)) spacesById.set(id, room);
  }
  const spaces = Array.from(spacesById.values(), ({ id, name, photos, sleeps, minimum, start, end, visit, listing }) => ({
    id, name, photos, sleeps, minimum, start, end, visit,
    overnight: !visit, dayUse: !!visit || dayRooms.has(id),
    dayHours: visit ?? dayRooms.get(id)?.visit,
    listing: listing ?? { category: '', description: '', heading: '', story: '', captions: [], features: [] },
  }));
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({ time: Date.now(), spaces, maintenance }));
  } catch { /* Storage is optional. */ }
  return spaces;
}

async function fetchSpaces(signal: AbortSignal) {
  const apikey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !apikey) throw new Error('Missing website configuration');
  const arrival = manilaToday();
  const dates = new URLSearchParams({ arrival, departure: addDays(arrival, 1) });
  const response = await fetch(url + '/functions/v1/guest-availability?' + dates,
    { headers: { apikey }, cache: 'no-store', signal });
  if (!response.ok) throw new Error('Catalog unavailable');
  const { options, maintenance, modes } = await response.json();
  let dayRooms: Room[] = [];
  if (modes?.day.length) {
    dates.set('departure', arrival);
    const visits = await fetch(url + '/functions/v1/guest-availability?' + dates,
      { headers: { apikey }, cache: 'no-store', signal });
    if (!visits.ok) throw Error('Day catalog unavailable');
    const day = await visits.json();
    dayRooms = day.options;
  }
  signal.throwIfAborted();
  return { spaces: rememberSpaces(options, maintenance, dayRooms), maintenance };
}

export function watchSpaces(lifetime: AbortSignal, render: (spaces: Space[]) => void, failed: () => void, requestedId?: string | null) {
  if (bookingClosed) {
    render(conceptSpaces);
    return;
  }
  let previous: string | undefined;
  function display(spaces: Space[]) {
    const next = JSON.stringify(spaces);
    if (next !== previous) render(spaces);
    previous = next;
  }
  let refreshIn = 0;
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
    if (cached?.time > Date.now() - maxAge && Array.isArray(cached.spaces) && cached.spaces.length &&
        (!requestedId || cached.spaces.some((room: Space) => room.id === requestedId))) {
      display(cached.spaces);
      if (!cached.maintenance) refreshIn = cached.time + freshFor - Date.now();
    }
  } catch { /* Fall through to the live catalog on a cache miss. */ }

  let request: AbortController;
  let timer: number;
  const notice = document.createElement('aside');
  notice.style.cssText = 'background:#eff5fa;color:#183454;padding:1rem;text-align:center;font:500 1rem/1.6 system-ui';
  notice.setAttribute('role', 'status');
  const message = document.createElement('span');
  const retry = document.createElement('button');
  retry.textContent = 'Retry';
  retry.style.cssText = 'border:1px solid;border-radius:2rem;padding:.3rem 1rem;margin-inline:.75rem;cursor:pointer';
  retry.onclick = refresh;
  const contact = document.createElement('a');
  contact.href = '/contact';
  contact.textContent = 'Contact the resort';
  notice.append(message, retry, contact);
  function refresh() {
    clearTimeout(timer);
    request?.abort();
    request = new AbortController();
    const signal = request.signal;
    fetchSpaces(AbortSignal.any([signal, AbortSignal.timeout(10000)])).then(({spaces, maintenance}) => {
      if (signal.aborted) return;
      notice.querySelector('figure')?.remove();
      display(spaces);
      notice.remove();
      if (maintenance) {
        message.textContent = maintenance;
        document.querySelector('#accommodation, #catalog-status, #tour-status')?.before(notice);
        timer = window.setTimeout(refresh, 30000);
      }
    }, () => {
      if (signal.aborted) return;
      if (previous === undefined) failed();
      message.textContent = 'Live accommodation details are unavailable. Please confirm availability with the resort.';
      document.querySelector('#accommodation, #catalog-status, #tour-status')?.before(notice);
      if (previous === undefined && !notice.querySelector('figure')) {
        const gallery = document.createElement('figure');
        gallery.style.margin = '1rem auto';
        for (const type of ['room','suite','villa']) {
          const photo = new Image();
          photo.src = '/booking-concepts/' + type + '-1-thumb.webp';
          photo.alt = 'Sample ' + type;
          photo.style.cssText = 'width:min(30%,15rem);margin:.25rem;border-radius:.6rem';
          gallery.append(photo);
        }
        const caption = document.createElement('figcaption');
        caption.style.cssText = "max-width:42rem;margin:auto";
        caption.textContent = 'Explore our sample room, suite and villa designs. These illustrations are for browsing only. Ask the resort about the layout and facilities for your stay.';
        gallery.append(caption);
        notice.append(gallery);
      }
      timer = window.setTimeout(refresh, 30000);
    });
  }
  if (refreshIn > 0) timer = window.setTimeout(refresh, refreshIn);
  else refresh();
  function stop() {
    request?.abort();
    clearTimeout(timer);
  }
  lifetime.addEventListener('abort', stop);
  window.addEventListener('online', refresh, { signal: lifetime });
  window.addEventListener('pagehide', stop, { signal: lifetime });
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); }, { signal: lifetime });
}

export function spaceTitle(name: string, type?: string) {
  return type && name.toLowerCase().endsWith(' ' + type.toLowerCase())
    ? [name.slice(0, -type.length).trim(), name.slice(-type.length)]
    : [name, ''];
}

export function setTitle(heading: HTMLElement, { name, listing }: Space) {
  const [title, category] = spaceTitle(name, listing.category);
  heading.querySelector('span')!.textContent = title;
  heading.querySelector('em')!.textContent = category;
}
