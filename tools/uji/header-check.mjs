// Cek header semua halaman (K-01c v3: tombol Kembali Klasik timbul): judul tidak terpotong, tombol tidak keluar layar,
// tata letak umum (layout-check.js), Klasik timbul / Modern rata. 393 & 360 × Klasik & Modern.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const ROUTES = ['/k01', '/k02', '/k03', '/k04', '/k05', '/u01', '/u02', '/u03', '/u04', '/p01', '/p01?tab=menipis', '/p04', '/p05', '/p06', '/p12', '/p09', '/t01'];
// Halaman yang memang tanpa tombol Kembali (Dashboard tanpa header; layar pertama Aktivasi): cukup cek tata letak
const NO_BACK = ['/u01', '/u03'];
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(1000);
await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
await sleep(800);
for (const [w, h] of [[393, 780], [360, 800]]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const mode of ['klasik', 'modern']) {
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    for (const r of ROUTES) {
      await page.goto(`${BASE}${r}`, { waitUntil: 'networkidle0' });
      await sleep(900);
      const info = await page.evaluate(() => {
        const back = [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === 'Kembali' && e.offsetParent !== null);
        const title = [...document.querySelectorAll('[role=heading]')][0];
        if (!back) return { back: false };
        const b = back.getBoundingClientRect();
        const t = title?.getBoundingClientRect();
        const lh = title ? parseFloat(getComputedStyle(title).lineHeight) : 0;
        return {
          back: true,
          inside: b.left >= 0 && b.right <= innerWidth,
          shadow: getComputedStyle(back).boxShadow !== 'none',
          title: title?.textContent,
          titleLines: t && lh ? Math.round(t.height / lh) : 0,
          titleCut: title ? title.scrollWidth > title.clientWidth + 1 : false,
          titleInside: t ? t.right <= innerWidth : true,
          overflowX: document.documentElement.scrollWidth > innerWidth,
        };
      });
      await page.evaluate(checker);
      const lay = await page.evaluate((n) => window.__layoutCheck(n), `${mode} @${w} ${r}`);
      const good = NO_BACK.includes(r) ? /: OK$/.test(lay) : info.back && info.inside && info.shadow === (mode === 'klasik') && (mode === 'modern' || !info.titleCut) && info.titleInside && !info.overflowX && /: OK$/.test(lay);
      if (!good) fails++;
      console.log(`${good ? 'OK   ' : 'GAGAL'} ${mode} @${w} ${r} judul "${info.title}" ${info.titleLines} baris ${good ? '' : JSON.stringify(info) + ' ' + lay}`);
    }
  }
}
console.log(fails ? `${fails} GAGAL` : 'SEMUA OK');
await browser.close();
