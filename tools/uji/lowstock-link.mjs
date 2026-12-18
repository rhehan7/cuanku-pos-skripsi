// Dashboard: kotak [Lihat] stok menipis → P-01 tab Stok Menipis, 2 ukuran × 2 mode (jumlah dibaca dari label, bukan angka tetap)
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
await sleep(800);
for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    const label = await page.evaluate(() => {
      const b = [...document.querySelectorAll('[role=button]')].find((e) => / produk stok menipis/.test(e.getAttribute('aria-label') || ''));
      b?.click();
      return b?.getAttribute('aria-label');
    });
    await sleep(1500);
    const txt = await page.evaluate(() => document.body.innerText);
    const good = !!label && page.url().includes('/p01?tab=menipis') && /Stok Menipis\s*\d/.test(txt);
    if (!good) bad++;
    console.log(`${good ? 'OK   ' : 'GAGAL'} ${mode} @${w} "${label}" → ${page.url()}`);
  }
}
console.log(`${bad} GAGAL`);
await browser.close();
