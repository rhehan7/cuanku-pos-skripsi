// Halaman Laporan penuh (Klasik & Modern) dengan transaksi contoh, untuk menilai baris tautan (Log Q-357)
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')).at(-1)?.click());
  await sleep(800);
  await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
  await sleep(800);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi transaksi contoh')).at(-1)?.click());
  await sleep(1200);
  await page.goto(`${BASE}/l01?p=bulan-ini`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  // Halaman digulir di dalam ScrollView: potret per layar sampai habis
  const sc = await page.evaluate(() => { const s = [...document.querySelectorAll('div')].find((e) => e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY !== 'visible'); return s ? s.scrollHeight : 0; });
  for (let i = 0, y = 0; y < sc && i < 5; i++, y += 640) {
    await page.evaluate((y) => { const s = [...document.querySelectorAll('div')].find((e) => e.scrollHeight > e.clientHeight + 50 && getComputedStyle(e).overflowY !== 'visible'); s.scrollTop = y; }, y);
    await sleep(400);
    await page.screenshot({ path: `shots/q357-${mode}-${i}.png` });
  }
  await page.close();
}
await browser.close();
