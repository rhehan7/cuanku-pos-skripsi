// Log Q-278: Laporan dengan ikon berwarna di judul kartu, Klasik + Modern, 393 & 360 (periode tahun lalu, contoh rugi).
// Pakai: node q278-shots.mjs  → shots/q278-<mode>-<lebar>.png + cek tata letak
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
const click = (prefix) =>
  page.evaluate((p) => {
    const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim().startsWith(p));
    all.at(-1)?.click();
    return all.length > 0;
  }, prefix);

await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi 13 produk contoh');
await sleep(800);
await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
await sleep(900);
await click('Isi data contoh 2 tahun lalu');
await sleep(900);
// Periode tahun lalu (berisi data contoh)
const y = new Date().getFullYear() - 1;
const url = `${BASE}/l01?p=pilih&dari=${y}-01-01&sampai=${y}-12-31`;
const fails = [];
for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const mode of ['klasik', 'modern']) {
      await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
      await page.goto(url, { waitUntil: 'networkidle0' });
      await sleep(1200);
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), `${mode} @${w}`);
      if (!res.endsWith(': OK')) fails.push(res);
      // Isi digulir di dalam ScrollView: layar dibuat tinggi supaya seluruh isi tergambar
      const h = 2300;
      await page.setViewport({ width: w, height: Math.min(h, 2600), deviceScaleFactor: 1, isMobile: true, hasTouch: true });
      await sleep(400);
      await page.screenshot({ path: `shots/q278-${mode}-${w}.png` });
      await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  }
}
await browser.close();
console.log(fails.length ? fails.join('\n') + `\n${fails.length} GAGAL` : 'Semua OK');
