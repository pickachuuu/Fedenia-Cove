export * from '../../../../../supabase/functions/_shared/demo/preview-data';

export function clockTime(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(part => String(part).padStart(2, '0')).join(':');
}

export function readTime(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}
