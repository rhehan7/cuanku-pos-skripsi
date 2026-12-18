// Bilah tab Rencana Belanja [Rencana (n) | Sedang Belanja (n) | Riwayat (n)] di layar sempit (setara huruf HP lebih besar;
// temuan pemilik 17/11/2026: "Renca|na" terpatah, lalu "Riwayat" keluar layar). Klasik + Modern di 393, 360, 330, 320.
// Pakai: node tab-sempit-check.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const press = (l) =>
  page.evaluate((l) => {
    const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith(l));
    all.at(-1)?.click();
    return all.length > 0;
  }, l);
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await press('Isi 13 produk contoh');
await sleep(800);
// Semua produk menipis → Rencana → Mulai Belanja hanya produk pertama (sisanya tetap di Rencana): ketiga tab berangka
await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
await sleep(900);
await (await page.$$('[role=checkbox]'))[0]?.click();
await press('Masukkan ke Rencana Belanja');
await sleep(700);
await page.goto(`${BASE}/r05-mulai`, { waitUntil: 'networkidle0' });
await sleep(900);
for (const box of (await page.$$('[role=checkbox]')).slice(1)) await box.click();
await press('Mulai Belanja');
await sleep(1200);

for (const mode of ['klasik', 'modern']) {
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  for (const w of [393, 360, 330, 320]) {
    await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    for (const tab of ['rencana', 'sedang', 'riwayat']) {
      await page.goto(`${BASE}/r01?tab=${tab}`, { waitUntil: 'networkidle0' });
      await sleep(700);
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), `${mode} ${tab}`);
      if (!res.endsWith(': OK')) fails.push(res);
      if (w === 320 || w === 393) await page.screenshot({ path: `shots/tab-sempit-${mode}-${tab}-${w}.png` });
    }
  }
}
await browser.close();
console.log(fails.length ? fails.join('\n') : 'Semua OK');
