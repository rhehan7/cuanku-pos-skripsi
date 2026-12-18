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
// Gambar layar ronde 14 (Log Q-269, Q-267, Q-260 f/h, Q-257 c)
await page.goto(BASE + '/t12', { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1500);
const shot = (name) => page.screenshot({ path: 'shots/r14-' + name + '.png' });
const scrollEnd = () => page.evaluate(() => document.querySelectorAll('div').forEach((d) => { if (d.scrollHeight > d.clientHeight + 20 && getComputedStyle(d).overflowY !== 'visible') d.scrollTop = d.scrollHeight; }));
for (const mode of ['modern', 'klasik']) {
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  const go = async (p, wait = 1000) => { await page.goto(BASE + p, { waitUntil: 'networkidle0' }); await sleep(wait); };
  await go('/p01'); await shot(mode + '-p01');
  await go('/p01?tab=menipis'); await shot(mode + '-menipis');
  await go('/r01?tab=rencana'); await shot(mode + '-rencana');
  await go('/r01?tab=sedang'); await shot(mode + '-sedang');
  await go('/r01?tab=riwayat'); await shot(mode + '-riwayat');
  await go('/l01'); await shot(mode + '-laporan');
  if (mode === 'modern') { await click('Periode aktif atau pilih tanggal lewat kalender'); await click('Pilih tanggal lewat kalender'); await sleep(700); await shot(mode + '-laporan-sheet'); }
  await go('/l05?jenis=masuk'); await shot(mode + '-rincian');
  await click('Ubah periode', true); await sleep(700); await shot(mode + '-rincian-sheet');
  await go('/t12'); await shot(mode + '-riwayat-trx');
  if (mode === 'klasik') { await click('Saring'); await sleep(700); await shot(mode + '-saring'); }
  await go('/t13'); await scrollEnd(); await sleep(500); await shot(mode + '-detail');
  await go('/l08?akun=QRIS&macam=cicilan'); await shot(mode + '-l08');
}
// Pratinjau warna latar B lalu Rencana Belanja (Modern)
await page.evaluate(() => { localStorage.setItem('setting.tampilan', 'modern'); localStorage.setItem('pratinjau.latar', 'b'); });
await page.goto(BASE + '/', { waitUntil: 'networkidle0' }); await sleep(1000); await shot('pratinjau-latar');
for (const c of ['a', 'b', 'c']) {
  await page.evaluate((v) => localStorage.setItem('pratinjau.latar', v), c);
  await page.goto(BASE + '/t12', { waitUntil: 'networkidle0' }); await sleep(1000); await shot('latar-' + c + '-t12');
  await page.goto(BASE + '/r01?tab=sedang', { waitUntil: 'networkidle0' }); await sleep(1000); await shot('latar-' + c + '-sedang');
}
await page.evaluate(() => localStorage.setItem('pratinjau.latar', 'sekarang'));
await browser.close();
console.log('selesai');
