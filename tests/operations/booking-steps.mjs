import assert from 'node:assert/strict';
import { base } from './ui-fixture.mjs';

export const button = (root,name) => root.getByRole('button',{name,exact:true}).first();

export async function createBooking(page,slug) {
  const name = 'QA Guest '+slug;
  await page.goto(base+'/');
  for (const step of ['New reservation','Continue','Add Guest Room','Continue']) {
    await button(page,step).click();
  }
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Lead guest').fill(name);
  await dialog.getByLabel('Email (optional)').fill(slug+'@example.test');
  await button(dialog,'Review').click();
  await button(dialog,'Create reservation').click();
  await page.waitForURL(url=>url.pathname==='/reservations');
  const search = page.getByRole('searchbox',{name:'Search reservations'});
  await search.fill(name);
  await page.getByRole('row',{name}).click();
  await page.getByRole('heading',{name}).waitFor();
  assert.equal(await page.getByRole('rowheader').count(),1);
  return name;
}
