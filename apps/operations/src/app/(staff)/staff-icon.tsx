const icons = {
  staff: 'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a4 4 0 0 1 0 7m2 4a4 4 0 0 1 3 4v2',
  filters: 'M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M18 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  arrival: 'M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5',
  departure: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
  deposits: 'M2 6h20v13H2zM2 10h20M6 15h4',
  rooms: 'M2 19V6m20 13v-6a3 3 0 0 0-3-3h-8v6M2 16h20M8 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  service: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7.5 12l3 3 6-6',
  maintenance: 'M21 6a6 6 0 0 1-7.5 7.5L6 21a2.1 2.1 0 0 1-3-3l7.5-7.5A6 6 0 0 1 18 3l-4 4 3 3z',
  out: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 5l14 14',
  edit: 'M15 5l4 4M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1z',
  back: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
};

export function StaffIcon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}
