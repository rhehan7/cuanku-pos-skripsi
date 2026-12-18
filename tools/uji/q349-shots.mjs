// Tampilan rentang tanggal di kalender Pilih Periode (Log Q-349, pilihan pemilik 21/11/2026), Klasik & Modern @393.
// Dua contoh rentang: (1) tanggal 4–18 (hari ini di luar rentang), (2) tanggal 12 – hari ini. Hasil digabung jadi satu
// gambar per mode: shots/q349-klasik.png dan shots/q349-modern.png. Pakai: node q349-shots.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOOKS = [['sekarang', 'Pilihan pemilik 21/11']];
const now = new Date();
const monthName = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const dayLabel = (d) => new RegExp(`, ${d} ${monthName}`);
fs.mkdirSync(new URL('./shots/', import.meta.url), { recursive: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const mode of ['klasik', 'modern']) {
  const cells = [];
  for (const [look, title] of LOOKS) {
    for (const [from, to] of [
      [4, 18],
      [12, now.getDate()],
      // Tanggal mulai di ujung baris (Minggu) dan akhir di awal baris (Senin): potongan pita di samping kotak
      [15, 16],
      [8, 16],
    ]) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
      await page.evaluate(
        (m, l) => {
          localStorage.setItem('setting.tampilan', m);
          localStorage.setItem('pratinjau.kalender', l);
        },
        mode,
        look,
      );
      await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
      await sleep(800);
      // Buka kalender (label tombol berbeda per mode, sama dengan l01-check)
      await page.evaluate((label) => {
        const el = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getAttribute('aria-label') === label && e.getClientRects().length).at(-1);
        el?.click();
      }, mode === 'klasik' ? 'Pilih sendiri' : 'Pilih tanggal lewat kalender');
      await sleep(700);
      for (const d of [from, to]) {
        await page.evaluate((src) => {
          const re = new RegExp(src);
          [...document.querySelectorAll('[role=button],button')].find((e) => re.test(e.getAttribute('aria-label') || ''))?.click();
        }, dayLabel(d).source);
        await sleep(250);
      }
      await sleep(400);
      // Potong dari baris nama hari sampai baris tanggal terakhir
      const box = await page.evaluate(() => {
        const days = [...document.querySelectorAll('[role=button],button')].filter((e) => /\d{4}(, |$)/.test(e.getAttribute('aria-label') || '') && e.getClientRects().length);
        const rects = days.map((e) => e.getBoundingClientRect());
        const top = Math.min(...rects.map((r) => r.top)) - 34;
        const bottom = Math.max(...rects.map((r) => r.bottom)) + 4;
        return { x: 0, y: Math.max(0, top), width: innerWidth, height: bottom - Math.max(0, top) };
      });
      const shot = await page.screenshot({ clip: box, encoding: 'base64' });
      cells.push({ title: `${title} — tgl ${from}–${to}${to === now.getDate() ? ' (hari ini)' : ''}`, shot });
      await ctx.close();
    }
  }
  // Gabung: 5 kolom (Sekarang, A–D) × 2 baris (dua contoh rentang)
  const page = await browser.newPage();
  await page.setViewport({ width: LOOKS.length * 410, height: 400, deviceScaleFactor: 1 });
  const cols = LOOKS.map((_, i) => cells.slice(i * 4, i * 4 + 4));
  const html = `<body style="margin:0;font:600 15px sans-serif;background:#fff"><div style="display:flex;gap:10px;padding:10px">${cols
    .map(
      (pair) =>
        `<div style="width:393px">${pair
          .map((c) => `<div style="margin:6px 0 4px">${c.title}</div><img style="width:393px;border:1px solid #ccc" src="data:image/png;base64,${c.shot}">`)
          .join('')}</div>`,
    )
    .join('')}</div></body>`;
  await page.setContent(html, { waitUntil: 'load' });
  const out = fileURLToPath(new URL(`./shots/q349-${mode}.png`, import.meta.url));
  await page.screenshot({ path: out, fullPage: true });
  await page.close();
  console.log(`OK    ${mode}: ${out}`);
}
await browser.close();
