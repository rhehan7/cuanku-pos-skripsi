// Ikon ⓘ sejajar garis atas huruf baris pertama (Log Q-348): potongan Dashboard "Belum ada penjualan…" dan keterangan
// kolom, Klasik & Modern @393 (2 baris) dan @700 (1 baris), resolusi 3×. Pakai: node q348-shots.mjs (gambar di shots/q348-*.png)
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const [mode, w] of [['klasik', 393], ['modern', 393], ['klasik', 700], ['modern', 700]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  const box = await page.evaluate(() => {
    const el = [...document.querySelectorAll('div')].filter((e) => e.textContent.startsWith('Belum ada penjualan hari ini') && e.children.length === 0).at(-1);
    el.scrollIntoView({ block: 'center' });
    const r = el.parentElement.getBoundingClientRect();
    return { x: r.x - 4, y: r.y - 4, width: r.width + 8, height: r.height + 8 };
  });
  await sleep(300);
  const b2 = await page.evaluate(() => {
    const el = [...document.querySelectorAll('div')].filter((e) => e.textContent.startsWith('Belum ada penjualan hari ini') && e.children.length === 0).at(-1);
    const r = el.parentElement.getBoundingClientRect();
    return { x: r.x - 4, y: r.y - 4, width: r.width + 8, height: r.height + 8 };
  });
  await page.screenshot({ path: fileURLToPath(new URL(`./shots/q348-${mode}-${w}.png`, import.meta.url)), clip: b2 ?? box });
  await page.close();
}
await browser.close();
console.log('OK');
