import { manilaToday, addDays } from '../../apps/website/src/lib/booking-preview.ts';

export async function chooseDates(page, { day = false, offset = 1, nights = 1 } = {}) {
  const picker = page.locator('.booking-picker');
  await picker.getByRole('button', { name: day ? /Choose visit date/ : /Choose stay dates/ }).click();
  const today = manilaToday();
  let month = today.slice(0, 7);
  for (const n of day ? [offset] : [offset, offset + nights]) {
    const date = addDays(today, n);
    const label = new Date(date).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
    const ready = page.locator('.arrival-key').filter({ hasText: day ? /visit/i : n === offset ? /check-in/ : /check-out/ });
    await ready.waitFor();
    if (date.slice(0, 7) !== month) {
      await page.locator('button[slot=next]:visible').click();
      month = date.slice(0, 7);
      await ready.waitFor();
    }
    await page.getByRole('gridcell').getByRole('button', { name: new RegExp(label) }).click();
  }
  await page.locator('.arrival-key').waitFor({ state: 'hidden' });
}

export async function reviewRoom(page, options) {
  await chooseDates(page, options);
  await page.locator('.booking-picker').getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.trip-panel').waitFor();
}
