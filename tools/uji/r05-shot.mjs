// Gambar halaman Mulai Belanja (pratinjau Log Q-230), Klasik + Modern @393: tiga produk Stok Menipis → Rencana → [Mulai
// Belanja]. Pakai: node r05-shot.mjs (gambar di shots/r05-mulai-*).
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const press = (label) =>
    page.evaluate((l) => {
      const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith(l));
      all.at(-1)?.click();
    }, label);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(800);
  await press('Isi 13 produk contoh');
  await sleep(800);
  await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
  await sleep(900);
  for (const box of (await page.$$('[role=checkbox]')).slice(0, 3)) await box.click();
  await press('Masukkan ke Rencana Belanja');
  await sleep(800);
  await page.goto(`${BASE}/r01?tab=rencana`, { waitUntil: 'networkidle0' });
  await sleep(900);
  await press('Mulai Belanja');
  await sleep(1200);
  // Satu produk tidak dicentang (dibeli di tempat lain) supaya kedua keadaan terlihat
  await (await page.$$('[role=checkbox]')).at(-1)?.click();
  await sleep(300);
  await page.screenshot({ path: `shots/r05-mulai-${mode}-393.png` });
  await ctx.close();
}
await browser.close();
console.log('selesai');
