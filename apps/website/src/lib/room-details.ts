// The static site has permanent legacy paths and a shared route for newly published rooms.
export const roomPath = (section: 'book' | 'accommodation', slug: string) =>
  '/' + section + '/' + (slug.startsWith('stay-') ? 'stay/?room=' + encodeURIComponent(slug) : encodeURIComponent(slug) + '/');

export const money = (centavos: number) => '₱' + (centavos / 100).toLocaleString('en-PH');

export const time = (minutes: number) => {
  const hour = Math.floor(minutes / 60);
  return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
};

const weekdayDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
});

export const tripDate = (day: string) => weekdayDate.format(new Date(day));
