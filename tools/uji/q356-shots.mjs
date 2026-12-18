// Judul kartu Laporan segaris dengan tepi kiri (Log Q-356) + cari "rokok" / "minuman" di Catat Transaksi (Log Q-355).
// Pakai: node q356-shots.mjs  → shots/q356-*.png + hasil cari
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
  await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  const x = await page.evaluate(() => {
    const left = (t) => { const e = [...document.querySelectorAll('*')].filter((n) => n.textContent.replace(/\u2060/g, '').startsWith(t)).at(-1); return e && Math.round(e.getBoundingClientRect().left); };
    return { pada: left('Pada tanggal'), ringkasan: left('Ringkasan') };
  });
  console.log(mode, 'tepi kiri teks', JSON.stringify(x));
  await page.screenshot({ path: `shots/q356-l01-${mode}.png`, clip: { x: 0, y: 0, width: 393, height: 420 } });
  await page.goto(`${BASE}/t01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  for (const q of ['rokok', 'minuman teh', 'makan']) {
    await page.click('input', { clickCount: 3 });
    await page.type('input', q);
    await sleep(500);
    const names = await page.evaluate(() => [...document.querySelectorAll('[role="button"]')].map((e) => e.getAttribute('aria-label') || '').filter((l) => /Rp|Habis|Stok/.test(l)).map((l) => l.split(',')[0]));
    console.log(mode, `cari "${q}" →`, names.join(' | '));
  }
  await page.close();
}
await browser.close();
