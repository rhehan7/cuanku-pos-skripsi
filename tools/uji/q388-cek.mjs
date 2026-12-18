// Log Q-388: isian Foto produk menampilkan foto utuh (tidak terpotong), sama seperti kartu produk.
// Foto tegak 300×600 (dibuat di browser) → layar potong → [Selesai] → pratinjau di isian: seluruh foto terlihat.
// Gambar: shots/q388-<mode>.png. Pakai: node q388-cek.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
// Foto tegak contoh: biru di atas, merah di bawah (bila terpotong, warna ujungnya hilang)
const maker = await browser.newPage();
const dataUrl = await maker.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1565c0';
  ctx.fillRect(0, 0, 300, 300);
  ctx.fillStyle = '#c62828';
  ctx.fillRect(0, 300, 300, 300);
  return canvas.toDataURL('image/png');
});
const sample = path.join(os.tmpdir(), 'q388-tegak.png');
fs.writeFileSync(sample, Buffer.from(dataUrl.split(',')[1], 'base64'));
const fails = [];
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true });
  const press = (label) =>
    page.evaluate((l) => {
      const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && ((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')).includes(l));
      all.at(-1)?.click();
    }, label);
  await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p04`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await press('Tambah Foto');
  await sleep(700);
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), press('Pilih dari galeri')]);
  await chooser.accept([sample]);
  await sleep(2500);
  await press('Selesai');
  await sleep(2500);
  // Gaya gambar pratinjau di isian (react-native-web: background-size pada div gambar)
  const size = await page.evaluate(() => {
    const el = document.querySelector('[aria-label="Foto produk"]');
    const inner = el && [...el.querySelectorAll('div')].find((d) => getComputedStyle(d).backgroundImage !== 'none');
    return inner ? getComputedStyle(inner).backgroundSize : null;
  });
  const isWhole = size === 'contain';
  if (!isWhole) fails.push(mode);
  console.log(`${isWhole ? 'OK    ' : 'GAGAL '}${mode}: pratinjau foto utuh (background-size ${size})`);
  await page.evaluate(() => document.querySelector('[aria-label="Foto produk"]')?.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `shots/q388-${mode}.png` });
  await ctx.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
