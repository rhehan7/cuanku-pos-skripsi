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
    // Belanja selesai 2 produk (Masukkan semua butuh ≥ 2), belanja berjalan 1 produk: produk menipis contoh cukup untuk
    // semua kelompok, karena produk yang sedang/sudah dibeli tidak bisa direncanakan lagi (Log Q-305)
    if (n >= (finish ? 2 : 1)) break;
    // [Pilih semua] dilewati: setiap belanja membawa dua produk berbeda (produk yang sedang dibelanjakan tidak bisa
    // direncanakan lagi, Log Q-305)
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
// Log Q-276: ✏ di dalam chip kelompok terpilih; Modern satu baris digeser ke samping, chip terpilih digeser masuk layar
const addGroup = async (name) => {
  await page.goto(BASE + '/p01?tab=menipis', { waitUntil: 'networkidle0' });
  await sleep(900);
  for (const b of await page.$$('[role=checkbox]')) {
    const can = await b.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0 && !/^Pilih semua|Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''));
    if (can) {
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
  await page.type('input[placeholder="Contoh: Pasar Induk"]', name);
  await click('Mulai Belanja');
  await sleep(1000);
};
await addGroup('Toko Haji Ibrohim');
await addGroup('Pasar Induk Kramat Jati');
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name + ' ' + info);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info));
};
const chipInfo = () =>
  page.evaluate(() => {
    const radios = [...document.querySelectorAll('[role=radiogroup][aria-label="Kelompok belanja"] [role=radio]')];
    const sel = radios.find((r) => r.getAttribute('aria-checked') === 'true');
    const edit = [...document.querySelectorAll('[aria-label="Ubah nama toko"]')].find((e) => e.getClientRects().length);
    const box = sel?.parentElement.getBoundingClientRect();
    const er = edit?.getBoundingClientRect();
    return {
      count: radios.length,
      // Satu baris = selisih posisi atas antarchip < 8 dp (chip terpilih bergeser 1,5 dp karena bingkainya)
      tops: (() => { const ts = radios.map((r) => r.getBoundingClientRect().top); return Math.max(...ts) - Math.min(...ts) < 8 ? 1 : 2; })(),
      selected: sel?.getAttribute('aria-label'),
      selRight: sel?.getBoundingClientRect().right,
      editInside: !!box && !!er && er.left >= box.left - 0.5 && er.right <= box.right + 0.5 && er.top >= box.top - 0.5 && er.bottom <= box.bottom + 0.5,
      editRight: er?.right,
      pageWidth: document.documentElement.scrollWidth,
    };
  });
for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const mode of ['modern', 'klasik']) {
    const tag = `${mode} @${w}`;
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(BASE + '/r01?tab=sedang', { waitUntil: 'networkidle0' });
    await sleep(1000);
    let c = await chipInfo();
    ok(`${tag} 3 chip kelompok`, c.count === 3, JSON.stringify(c));
    ok(`${tag} ✏ di dalam chip terpilih`, c.editInside, JSON.stringify(c));
    if (mode === 'modern') ok(`${tag} chip satu baris (digeser ke samping)`, c.tops === 1, JSON.stringify(c));
    ok(`${tag} halaman tidak melebar ke samping`, c.pageWidth <= w, JSON.stringify(c));
    await page.screenshot({ path: `shots/r18-${mode}-${w}-a.png` });
    // Pilih chip terakhir (bisa di luar layar di Modern): chip terpilih + ✏ digeser masuk layar
    await page.evaluate(() => [...document.querySelectorAll('[role=radiogroup][aria-label="Kelompok belanja"] [role=radio]')].at(-1).click());
    await sleep(1200);
    c = await chipInfo();
    ok(`${tag} chip terakhir terpilih, ✏ di dalamnya, terlihat penuh`, c.selected?.startsWith('Pasar Induk') && c.editInside && c.editRight <= w - (mode === 'modern' ? 8 : 0) + 0.5, JSON.stringify(c));
    await page.screenshot({ path: `shots/r18-${mode}-${w}-b.png` });
    // ✏ membuka dialog Ubah nama toko
    await click('Ubah nama toko', true);
    await sleep(600);
    ok(`${tag} ✏ membuka dialog`, (await page.evaluate(() => document.body.innerText)).includes('Nama toko (tidak wajib)'));
  }
}
await browser.close();
console.log(fails.length ? fails.length + ' GAGAL' : 'Semua OK');
