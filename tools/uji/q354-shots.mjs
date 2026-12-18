// Kolom pencarian Catat Transaksi (Log Q-354): jarak atas/bawah/samping 16 dp, sebelum dan sesudah daftar digulir.
// Pakai: node q354-shots.mjs  → shots/q354-<mode>-<awal|gulir>.png + jarak terukur (DOM)
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')).at(-1)?.click());
  await sleep(800);
  await page.goto(`${BASE}/t01`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  for (const step of ['awal', 'gulir']) {
    if (step === 'gulir') {
      await page.evaluate(() => {
        const sc = [...document.querySelectorAll('div')].find((e) => e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY !== 'visible');
        sc.scrollTop = 120;
      });
      await sleep(500);
    }
    const m = await page.evaluate(() => {
      const input = document.querySelector('input');
      // Kotak kolom = leluhur input yang berbingkai
      let box = input; while (box && parseFloat(getComputedStyle(box).borderTopWidth) === 0) box = box.parentElement;
      const b = box.getBoundingClientRect();
      const wrap = box.parentElement.getBoundingClientRect();
      // Kartu produk pertama yang terlihat di bawah kolom
      const list = [...document.querySelectorAll('div')].find((e) => e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY !== 'visible').getBoundingClientRect();
      return { atas: +(b.top - wrap.top).toFixed(1), kiri: +(b.left - wrap.left).toFixed(1), bawahSampaiDaftar: +(list.top - b.bottom).toFixed(1) };
    });
    console.log(mode, step, JSON.stringify(m));
    await page.screenshot({ path: `shots/q354-${mode}-${step}.png`, clip: { x: 0, y: 0, width: 393, height: 300 } });
  }
  await page.close();
}
await browser.close();
