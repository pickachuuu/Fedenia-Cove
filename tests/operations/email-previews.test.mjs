import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium, firefox, webkit } from 'playwright';
import { bookingEmailHtml } from '../../supabase/functions/_shared/demo/booking-email.ts';
import { sampleEmail, templateKinds } from '../../supabase/functions/_shared/demo/email-templates.ts';

for (const engine of (process.env.UI_BROWSERS || 'chromium').split(',')) {
  test(engine + ' offline guest email previews fit narrow dialogs and desktop', async () => {
    const browser = await ({chromium,firefox,webkit})[engine].launch({ timeout: 15000 });
    try {
      const requests = [];
      for (const width of [280, 320, 375, 620]) {
        const page = await browser.newPage({ viewport: { width, height: 620 } });
        await page.route('**/*', route => { requests.push(route.request().url()); return route.abort(); });
        for (const kind of templateKinds) {
          const message = sampleEmail(kind, '2027-03-02', crypto.randomUUID());
          await page.setContent(bookingEmailHtml(message, 'preview'), { timeout: 5000 });
          const result = await page.evaluate(() => ({
            images: [...document.images].filter(image => image.naturalWidth > 0).length,
            broken: [...document.images].some(image => !image.naturalWidth),
            width: document.documentElement.scrollWidth,
            reference: document.body.innerText.includes('SAMPLE-001'),
            title: document.querySelector('h1')?.textContent,
          }));
          assert.deepEqual(result, {
            images: kind === 'access' ? 2 : 4, broken: false, width, reference: true, title: message.subject.split(' · ')[0],
          }, kind + ' at ' + width + 'px');
        }
        await page.close();
      }
      assert.deepEqual(requests, []);
    } finally {
      await browser.close();
    }
  });
}
