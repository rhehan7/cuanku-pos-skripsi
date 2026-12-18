// Ukur letak tinta ikon peringatan stok (⚠ ⊗) dibanding tinta teks di kartu ringkasan Dashboard (Log Q-351).
// Pakai: node q351-measure.mjs  → angka per baris + gambar shots/q351-<mode>.png
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // Data sendiri: 13 produk contoh (ada yang stok menipis dan habis)
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')).at(-1)?.click());
  await sleep(800);
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  const rows = await page.evaluate(() => {
    const els = [...document.querySelectorAll('div')].filter((e) => /produk stok (habis|menipis)$/.test(e.textContent) && e.children.length === 0);
    if (!els.length) return null;
    els[0].scrollIntoView({ block: 'center' });
    return els.map((e) => e.textContent);
  });
  if (!rows) { console.log(mode, 'tidak ada baris stok'); await page.close(); continue; }
  await sleep(300);
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll('div')].filter((e) => /produk stok (habis|menipis)$/.test(e.textContent) && e.children.length === 0).map((e) => {
      const row = e.parentElement.getBoundingClientRect();
      return { text: e.textContent, x: row.x, y: row.y, w: row.width, h: row.height };
    }));
  for (const b of boxes) {
    const clip = { x: b.x, y: b.y - 2, width: b.w, height: b.h + 4 };
    const png = await page.screenshot({ clip, encoding: 'base64' });
    // Analisis piksel di halaman: kolom ikon (warna) vs kolom teks (gelap)
    const res = await page.evaluate(async (data) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      const ink = (x, y) => { const i = (y * c.width + x) * 4; const r = px[i], gg = px[i + 1], bb = px[i + 2]; return { dark: r + gg + bb < 300, colored: Math.max(r, gg, bb) - Math.min(r, gg, bb) > 80 }; };
      let icon = [1e9, -1], text = [1e9, -1], textFirstCol = -1;
      for (let x = 0; x < c.width; x++) for (let y = 0; y < c.height; y++) {
        const p = ink(x, y);
        if (p.colored && x < 40 * 4) { icon[0] = Math.min(icon[0], y); icon[1] = Math.max(icon[1], y); }
        else if (p.dark && !p.colored && x > 30 * 4) { text[0] = Math.min(text[0], y); text[1] = Math.max(text[1], y); }
      }
      // Tinta angka pertama saja (tinggi kapital, tanpa descender)
      let digit = [1e9, -1];
      let start = -1;
      for (let x = 30 * 4; x < c.width && (start < 0 || x < start + 7 * 4); x++) for (let y = 0; y < c.height; y++) {
        const p = ink(x, y); if (p.dark && !p.colored) { if (start < 0) start = x; digit[0] = Math.min(digit[0], y); digit[1] = Math.max(digit[1], y); }
      }
      return { icon: icon.map((v) => v / 4), text: text.map((v) => v / 4), digit: digit.map((v) => v / 4) };
    }, png);
    const mid = (a) => ((a[0] + a[1]) / 2).toFixed(2);
    console.log(mode, b.text, 'ikon', res.icon, 'tengah', mid(res.icon), '| angka', res.digit, 'tengah', mid(res.digit), '| semua teks', res.text, 'tengah', mid(res.text));
  }
  const all = boxes.reduce((a, b) => ({ y0: Math.min(a.y0, b.y), y1: Math.max(a.y1, b.y + b.h) }), { y0: 1e9, y1: 0 });
  const cardBox = await page.evaluate(() => {
    const h = [...document.querySelectorAll('*')].filter((e) => e.textContent.replace(/⁠/g, '') === 'Ringkasan hari ini').at(-1);
    let el = h; while (el && (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' || el.getBoundingClientRect().height < 100)) el = el.parentElement;
    const b = el.getBoundingClientRect(); return { x: b.x - 4, y: b.y - 4, width: b.width + 8, height: b.height + 8 };
  });
  await page.screenshot({ path: fileURLToPath(new URL(`./shots/q353-card-${mode}.png`, import.meta.url)), clip: cardBox });
  await page.close();
}
await browser.close();
