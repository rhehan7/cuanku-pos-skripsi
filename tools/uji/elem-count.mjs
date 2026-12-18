// Ukuran pasti kinerja (pemilik 03/11/2026): jumlah elemen tampilan per halaman di 393×780, Klasik + Modern.
// Tidak naik turun mengikuti keadaan komputer; dibandingkan dengan hasil sebelumnya (file JSON) bila diberikan.
// Pakai: node elem-count.mjs <label> [pembanding.json]   (acuan tetap: acuan-elem.json, perbarui bila halaman memang berubah)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const [label = 'hasil', compareFile] = process.argv.slice(2);
const ROUTES = [
  ['K-01', '/k01'], ['K-02', '/k02'], ['K-03', '/k03'], ['K-04', '/k04'], ['K-05', '/k05'],
  ['U-01', '/u01'], ['U-02', '/u02'], ['U-03', '/u03'], ['U-04', '/u04'],
  ['P-01', '/p01'], ['P-03', '/p01?tab=menipis'], ['P-04', '/p04'], ['P-05', '/p05'], ['P-06', '/p06'], ['P-12', '/p12'],
  ['P-09', '/p09'], ['P-08', '/p09?contoh=1'], ['P-10', '/p09?riwayat=1'],
  ['T-01', '/t01'],
  ...(process.env.EXTRA ? process.env.EXTRA.split(',').map((x) => x.split('=')) : []),
];
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
await sleep(800);

const result = {};
for (const mode of ['klasik', 'modern']) {
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  for (const [id, path] of ROUTES) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    // Elemen di dalam halaman aktif saja (halaman lain di tumpukan tidak dihitung): semua elemen di bawah <body>
    result[`${id} ${mode}`] = await page.evaluate(() => document.body.querySelectorAll('*').length);
  }
}
await browser.close();

const before = compareFile && fs.existsSync(compareFile) ? JSON.parse(fs.readFileSync(compareFile, 'utf8')) : null;
console.log(`== ${label}: jumlah elemen per halaman (393, Normal) ==`);
for (const [k, v] of Object.entries(result)) {
  const b = before?.[k];
  const diff = b === undefined ? '' : v === b ? '  (sama)' : `  (${v > b ? '+' : ''}${v - b}, ${(((v - b) / b) * 100).toFixed(1)}%)`;
  console.log(`${String(v).padStart(6)}  ${k}${diff}`);
}
fs.writeFileSync(`elem-${label}.json`, JSON.stringify(result, null, 1));
