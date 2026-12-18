// Gambar layar halaman utama (Modern 393) untuk tinjauan tampilan "clean" (Log Q-260). Pakai: node shots-clean.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const ROUTES = [
  '/u01', '/u02', '/u03', '/u04', '/p01', '/p01?tab=menipis', '/p04', '/p04?label=tepi', '/p05', '/p06', '/p12', '/p09', '/p09?contoh=1', '/p09?riwayat=1',
  '/t01', '/t05', '/t08', '/t10', '/t11', '/t12', '/t13', '/t16', '/t17', '/t19', '/t20',
  '/l01', '/l03', '/l04', '/l05', '/l05?jenis=masuk&varian=a', '/l05?jenis=masuk&varian=b', '/l06', '/l06-pembelian', '/l07', '/l08?akun=QRIS&macam=cicilan',
  '/r01?tab=rencana', '/r02', '/r02-pilih', '/r05-mulai', '/l08?macam=mdr', '/r01?tab=sedang', '/r01?tab=riwayat', '/r04-stok', '/r04-stok?sesi=semua', '/y01', '/y02', '/y03',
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
// Sapuan LEMBAR & DIALOG (pemilik 17–18/11/2026: "tombol beda tinggi" di lembar Saring lolos karena tombol-check hanya membuka
// rute). Setiap lembar/dialog yang sering dipakai dibuka lewat tombolnya, lalu layout-check memeriksa tombol berdampingan sama
// tinggi, teks tidak terpotong / kata tidak patah, tidak melebar ke samping. 393 & 360 × Klasik & Modern.
// Tambah baris di OPEN setiap ada lembar/dialog baru.
await page.goto(BASE + '/t12', { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1500);
// route, tombol pembuka (awalan label), mode (null = keduanya)
const OPEN = [
  { route: '/t12', press: 'Saring', mode: 'klasik' },
  { route: '/t12', press: 'Periode', mode: 'klasik' },
  { route: '/t12', press: 'Filter', mode: 'modern' },
  { route: '/l01', press: 'Pilih tanggal lewat kalender', mode: 'modern' },
  { route: '/l01', press: 'Pilih sendiri', mode: 'klasik' },
  { route: '/l05?jenis=masuk', press: 'Ubah periode' },
  { route: '/l05?jenis=keluar', press: 'Ubah periode' },
  { route: '/r01?tab=sedang', press: 'Ubah nama toko' },
  { route: '/r01?tab=sedang', press: 'Batalkan Belanja' },
  { route: '/r01?tab=sedang', press: 'Selesaikan Belanja' },
  { route: '/t13', press: 'Batalkan Transaksi' },
];
// BILAH=48: tiruan bilah status 24 dp + bilah navigasi 48 dp (layar 852 = Redmi 9T utuh); dicek juga tombol/teks lembar yang
// tertimbun bilah navigasi (Log Q-283)
const BAR = Number(process.env.BILAH || 0);
if (BAR) await page.evaluate((b) => localStorage.setItem('uji.bilah-navigasi', String(b)), BAR);
const coveredByBar = () =>
  page.evaluate((bar) => {
    const vh = innerHeight;
    const out = [];
    for (const el of document.querySelectorAll('[role=button],[role=radio],[role=checkbox],[role=switch],input,textarea,div,span')) {
      if ((el.tagName === 'DIV' || el.tagName === 'SPAN') && (el.children.length || (el.innerText || '').trim().length < 2 || el.closest('[role=button],[role=radio],[role=checkbox]'))) continue;
      const rc = el.getBoundingClientRect();
      if (!rc.width || !rc.height || rc.bottom <= vh - bar + 0.5 || rc.top >= vh) continue;
      const y = Math.max(vh - bar + 1, Math.min(vh - 1, rc.top + 2));
      const x = Math.min(rc.right - 2, Math.max(rc.left + 2, (rc.left + rc.right) / 2));
      const top = document.elementFromPoint(x, y);
      if (top && (el === top || el.contains(top))) out.push((el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || '?').trim().replace(/\s+/g, ' ').slice(0, 40));
    }
    return [...new Set(out)];
  }, BAR);
const fails = [];
for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: BAR ? 852 : 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const mode of ['klasik', 'modern']) {
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    for (const o of OPEN) {
      if (o.mode && o.mode !== mode) continue;
      const tag = `${mode} @${w} ${o.route} [${o.press}]`;
      await page.goto(BASE + o.route, { waitUntil: 'networkidle0' });
      await sleep(900);
      // Tombol pembuka bisa berupa tombol atau chip pilihan (radio), mis. [Pilih periode] Laporan Klasik
      const opened =
        (await click(o.press)) ||
        (await page.evaluate((p) => {
          const all = [...document.querySelectorAll('[role=radio]')].filter((e) => e.getClientRects().length && (e.innerText || '').trim().includes(p));
          all.at(-1)?.click();
          return all.length > 0;
        }, o.press));
      if (!opened) {
        fails.push(`${tag}: tombol pembuka tidak ditemukan`);
        continue;
      }
      await sleep(800);
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), tag);
      if (BAR) {
        // Lembar yang isinya digulir: gulir ke ujung bawah dulu (yang tertimbun di posisi akhir tidak pernah bisa ditekan)
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('*')) {
            const cs = getComputedStyle(el);
            if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) el.scrollTop = el.scrollHeight;
          }
        });
        await sleep(400);
        const hits = await coveredByBar();
        if (hits.length) {
          fails.push(`${tag}: tertimbun bilah navigasi: ${hits.join(' | ')}`);
          await page.screenshot({ path: `shots/bilah-lembar-${mode}-${w}-${o.press.replace(/\W+/g, '_')}.png` });
        }
      }
      if (!res.endsWith(': OK')) {
        fails.push(res);
        await page.screenshot({ path: `shots/lembar-gagal-${mode}-${w}-${o.press.replace(/\W+/g, '_')}.png` });
      }
    }
  }
}
if (BAR) await page.evaluate(() => localStorage.removeItem('uji.bilah-navigasi'));
await browser.close();
for (const f of fails) console.log('GAGAL ' + f);
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua lembar OK');
