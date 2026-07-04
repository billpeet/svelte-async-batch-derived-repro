// Optional headless verification of the numbers in the README.
// Usage: pnpm add -D @playwright/test && pnpm exec playwright install chromium
//        then: pnpm dev --port 5199 (in another terminal) && node check.mjs
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://localhost:5199/');
await page.waitForSelector('#baseline');
await page.waitForFunction(() => document.querySelector('#async')?.textContent?.includes('0'));

// Baseline: invalidate with no pending async work
await page.click('#baseline');
await page.waitForFunction(() => /baseline.*executed/.test(document.querySelector('#report')?.textContent ?? ''));
console.log('BASELINE :', await page.textContent('#report'));

// Pathological: invalidate while the async derived is pending
await page.click('#pending');
await page.waitForFunction(
  () => /while async pending.*executed/.test(document.querySelector('#report')?.textContent ?? ''),
  undefined,
  { timeout: 15000 }
);
console.log('PENDING  :', await page.textContent('#report'));

await browser.close();
