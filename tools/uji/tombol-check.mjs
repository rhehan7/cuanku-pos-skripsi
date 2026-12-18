// Sapu semua halaman (pemilik 12/11/2026): pemeriksa tata letak (layout-check.js, termasuk "tombol beda tinggi") di
// setiap rute, 393×780 dan 360×800, Klasik + Modern, dengan data contoh (produk, transaksi, belanja berjalan + riwayat).
// Hanya menampilkan yang bermasalah. Pakai: node tombol-check.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const ROUTES = [
  '/u01', '/u02', '/u03', '/u04', '/p01', '/p01?tab=menipis', '/p04', '/p04?label=tepi', '/p05', '/p06', '/p12', '/p09', '/p09?contoh=1', '/p09?riwayat=1',
  '/t01', '/t05', '/t08', '/t10', '/t11', '/t12', '/t13', '/t16', '/t17', '/t19', '/t20',
  '/l01', '/l03', '/l04', '/l05', '/l05?jenis=masuk&varian=a', '/l05?jenis=masuk&varian=b', '/l06', '/l06-pembelian', '/l07', '/l08?akun=QRIS&macam=cicilan',
  '/r01?tab=rencana', '/r01?tab=rencana&angka=bulat', '/r02', '/r02-pilih', '/r05-mulai', '/l08?macam=mdr', '/r01?tab=sedang', '/r01?tab=riwayat', '/r04-stok', '/r04-stok?sesi=semua', '/y01', '/y02', '/y03',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
// Tombol berlabel `prefix` (exact = label persis) yang terlihat; yang terakhir = paling atas (dialog di atas halaman)
const click = (prefix, exact = false) =>
  page.evaluate(
    (p, exact) => {
      const all = [...document.querySelectorAll('[role=button]')].filter((e) => {
        const a = (e.getAttribute('aria-label') || e.innerText || '').trim();
        return e.getClientRects().length && (exact ? a === p : a.startsWith(p));
      });
      all.at(-1)?.click();
      return all.length > 0;
    },
    prefix,
    exact,
  );

await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi 13 produk contoh');
await sleep(800);
// Data belanja: dua produk stok menipis → Rencana → Mulai → Selesaikan (riwayat), lalu dua lagi → Mulai (sedang berjalan)
const shop = async (finish) => {
  await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
  await sleep(900);
  const boxes = await page.$$('[role=checkbox]');
  let n = 0;
  for (const b of boxes) {
    // Belanja selesai 2 produk, belanja berjalan 1 produk; [Pilih semua] dan produk yang sudah diurus dilewati (produk yang
    // sedang/sudah dibeli tidak bisa direncanakan lagi, Log Q-305)
    if (n >= (finish ? 2 : 1)) break;
    if (await b.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0 && !/^Pilih semua|Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''))) {
      await b.click();
      n++;
      await sleep(150);
    }
  }
  await click('Masukkan ke Rencana Belanja');
  await sleep(600);
  await page.goto(`${BASE}/r01`, { waitUntil: 'networkidle0' });
  await sleep(800);
  // [Mulai Belanja] → halaman Mulai Belanja (Log Q-230) → [Mulai Belanja] di sana
  await click('Mulai Belanja');
  await sleep(900);
  await click('Mulai Belanja');
  await sleep(900);
  if (finish) {
    await click('Selesaikan Belanja');
    await sleep(500);
    await click('Selesaikan', true);
    await sleep(900);
    if (!page.url().includes('tab=riwayat')) console.log('GAGAL menyiapkan riwayat belanja');
  }
};
await shop(true);
await shop(false);
// Pratinjau Masukkan ke Stok butuh id kegiatan yang sudah selesai
const done = await page.evaluate(() => JSON.parse(localStorage.getItem('db.shoppingSessions') || '[]').find((x) => x.status === 'SELESAI')?.id);
ROUTES[ROUTES.indexOf('/r04-stok')] = `/r04-stok?sesi=${done}`;

const bad = [];
for (const [w, h] of [[393, 780], [360, 800]]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const mode of ['klasik', 'modern']) {
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    for (const path of ROUTES) {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(900);
      await page.evaluate(checker);
      const res = await page.evaluate((l) => window.__layoutCheck(l), `${path} ${mode}`);
      if (!res.endsWith(': OK')) bad.push(res);
    }
  }
}
await browser.close();
console.log(bad.length ? bad.join('\n') : 'Semua halaman OK');
