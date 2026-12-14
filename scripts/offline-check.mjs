// Optional end-to-end check that the installed app works with no network.
//   npm run build && npm run preview &        (serves http://localhost:4173)
//   npm i -D playwright && npx playwright install chromium
//   node scripts/offline-check.mjs [url]
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('.fbtn');
await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
await page.waitForTimeout(4000); // let the precache finish
await ctx.setOffline(true);
await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.fbtn', { timeout: 8000 });
const imgsOk = await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
await page.click('.fbtn');
await page.click('button[aria-label="Thor"]');
const picked = await page.$$eval('.selslot.on', (n) => n.length);
console.log(JSON.stringify({ offlineReload: true, imagesLoaded: imgsOk, interactiveOffline: picked === 1 }));
await browser.close();
process.exit(imgsOk && picked === 1 ? 0 : 1);
