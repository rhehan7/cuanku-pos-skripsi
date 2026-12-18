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
await shop(false);
const done = await page.evaluate(() => JSON.parse(localStorage.getItem('db.shoppingSessions') || '[]').find((x) => x.status === 'SELESAI')?.id);
ROUTES[ROUTES.indexOf('/r04-stok')] = `/r04-stok?sesi=${done}`;




// Log Q-268: nama toko bisa diubah di Sedang Belanja; centang segmen tidak menutup label 2 baris
const text = () => page.evaluate(() => document.body.innerText);
let bad = 0;
const ok = (name, cond, info = '') => { if (!cond) bad++; console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info)); };
for (const mode of ['modern', 'klasik']) {
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(BASE + '/r01?tab=sedang', { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.screenshot({ path: 'shots/r13-' + mode + '-sedang.png' });
  // Label tab 2 baris tidak tertimpa lingkaran centang: dasar teks label di atas puncak lingkaran
  const gap = await page.evaluate(() => {
    const tab = [...document.querySelectorAll('[role=tab],[role=radio],[role=button]')].find((e) => (e.innerText || '').startsWith('Sedang Belanja'));
    const label = [...tab.querySelectorAll('div')].filter((d) => d.childElementCount === 0 && d.innerText.trim()).at(-1);
    const r = label.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    return { textBottom: r.bottom, checkTop: box.bottom - 9, top: r.top - box.top, bottom: box.bottom - r.bottom };
  });
  ok(mode + ' label 2 baris tidak tertutup centang (jarak atas ' + gap.top.toFixed(0) + ', bawah ' + gap.bottom.toFixed(0) + ')', gap.textBottom <= gap.checkTop + 0.5, JSON.stringify(gap));
  await click('Ubah nama toko', true);
  await sleep(600);
  ok(mode + ' dialog Ubah nama toko terbuka', (await text()).includes('Nama toko (tidak wajib)'));
  await page.screenshot({ path: 'shots/r13-' + mode + '-dialog.png' });
  // Kolom sudah berisi nama sekarang (bisa dari putaran sebelumnya): diganti seluruhnya
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type(mode === 'modern' ? 'Toko Haji Ibrohim' : 'Pasar Induk');
  await click('Simpan', true);
  await sleep(800);
  const after = await text();
  const name = mode === 'modern' ? 'Toko Haji Ibrohim' : 'Pasar Induk';
  ok(mode + ' tersimpan: toast + nama di bagian atas + chip kelompok', after.includes('Nama toko diubah menjadi ' + name) && after.split(name).length >= 3, after.slice(0, 200).replace(/\n/g, ' / '));
  await click('Ubah nama toko', true);
  await sleep(500);
  await click('Simpan', true);
  await sleep(500);
  ok(mode + ' simpan tanpa perubahan dijelaskan', (await text()).includes('Nama toko tidak berubah.'));
  await page.screenshot({ path: 'shots/r13-' + mode + '-sesudah.png' });
}
await browser.close();
console.log(bad ? bad + ' GAGAL' : 'Semua OK');
