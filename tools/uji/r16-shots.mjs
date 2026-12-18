// Gambar layar halaman utama (Modern 393) untuk tinjauan tampilan "clean" (Log Q-260). Pakai: node shots-clean.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const ROUTES = [
  '/u01', '/u02', '/u03', '/u04', '/p01', '/p01?tab=menipis', '/p04', '/p04?label=tepi', '/p05', '/p06', '/p12', '/p09', '/p09?contoh=1', '/p09?riwayat=1',
  '/t01', '/t05', '/t08', '/t10', '/t11', '/t12', '/t13', '/t16', '/t17', '/t19', '/t20',
  '/l01', '/l03', '/l04', '/l05', '/l05?jenis=masuk&varian=a', '/l05?jenis=masuk&varian=b', '/l06', '/l06-pembelian', '/l07', '/l08?akun=QRIS&macam=cicilan',
  '/r01?tab=rencana', '/r02', '/r05-mulai', '/l08?macam=mdr', '/r01?tab=sedang', '/r01?tab=riwayat', '/r04-stok', '/r04-stok?sesi=semua', '/y01', '/y02', '/y03',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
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
const shop = async (finish) => {
  await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
  await sleep(900);
  const boxes = await page.$$('[role=checkbox]');
  let n = 0;
  for (const b of boxes) {
    if (n >= 2) break;
    if (await b.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0)) {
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
await shop(false);
const done = await page.evaluate(() => JSON.parse(localStorage.getItem('db.shoppingSessions') || '[]').find((x) => x.status === 'SELESAI')?.id);
ROUTES[ROUTES.indexOf('/r04-stok')] = `/r04-stok?sesi=${done}`;
// Gambar layar ronde 16: dua belanja berjalan (Q-271), label Nama toko, Riwayat latar A, Laporan, Detail
await page.goto(BASE + '/p01?tab=menipis', { waitUntil: 'networkidle0' });
await sleep(900);
for (const b of await page.$$('[role=checkbox]')) {
  if (await b.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0 && !(e.getAttribute('aria-label') || '').startsWith('Pilih semua'))) {
    await b.click();
    break;
  }
}
await click('Masukkan ke Rencana Belanja');
await sleep(600);
await page.evaluate(() => localStorage.setItem('setting.tampilan', 'modern'));
await page.goto(BASE + '/r05-mulai', { waitUntil: 'networkidle0' });
await sleep(900);
await click('Belanja baru di toko lain', true);
await sleep(300);
await page.type('input[placeholder="Contoh: Pasar Induk"]', 'Toko Haji Ibrohim');
await click('Mulai Belanja');
await sleep(1000);
await page.goto(BASE + '/t12', { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1500);
for (const mode of ['modern', 'klasik']) {
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  const go = async (p) => {
    await page.goto(BASE + p, { waitUntil: 'networkidle0' });
    await sleep(1000);
  };
  await go('/r01?tab=sedang');
  await page.screenshot({ path: `shots/r16-${mode}-sedang.png` });
  await go('/t12');
  await page.screenshot({ path: `shots/r16-${mode}-t12.png` });
  await go('/l01');
  await page.screenshot({ path: `shots/r16-${mode}-l01.png` });
  await go('/l05?jenis=masuk');
  await page.screenshot({ path: `shots/r16-${mode}-l05.png` });
  if (mode === 'modern') {
    await go('/t13');
    await page.evaluate(() =>
      document.querySelectorAll('div').forEach((d) => {
        if (d.scrollHeight > d.clientHeight + 20 && getComputedStyle(d).overflowY !== 'visible') d.scrollTop = d.scrollHeight;
      }),
    );
    await sleep(400);
    await page.screenshot({ path: `shots/r16-${mode}-t13.png` });
    await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await go('/r05-mulai');
    await click('Belanja baru di toko lain', true);
    await sleep(400);
    await page.screenshot({ path: 'shots/r16-label-zoom.png', clip: { x: 16, y: 140, width: 260, height: 60 } });
    await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  }
}
await browser.close();
console.log('selesai');
