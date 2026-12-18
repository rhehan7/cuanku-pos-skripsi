// Tahap responsif (Log Q-369 B.4, aturan "Cek tampilan diringkas" 28/10/2026): semua halaman aplikasi di HP kecil, tablet,
// dan ukuran huruf aplikasi Besar / Sangat besar, Klasik + Modern. Per kombinasi: pemeriksa tata letak (layout-check.js:
// melebar ke samping, keluar layar, teks terpotong, kata patah, tombol berdampingan beda tinggi), halaman galat, dan di
// tablet: tombol/kolom tidak melebar melewati `size.contentMax` (600 dp, isi di tengah).
// Pakai: node responsif.mjs [kelompok …] [ONLY=/rute,/rute]   kelompok: normal | kecil | tablet | huruf | keypad (bawaan: semua)
// Hasil: daftar masalah per halaman di layar + shots/resp/<kelompok>/<mode>-<lebar>x<tinggi>[-huruf]-<rute>.png
// Data contoh disiapkan sendiri (produk, transaksi, belanja), lalu isi penyimpanan disalin ke setiap jendela uji.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith('ONLY='))?.slice(5).split(',');
const groupsAsked = args.filter((a) => !a.includes('='));

// Ukuran: HP kecil (tinggi 640 = layar pendek), tablet tegak & mendatar (Log 28/10/2026 "Responsif — tablet"),
// huruf aplikasi diuji di 360×800 (HP normal tersempit)
const GROUPS = {
  // HP normal (cek sebelum commit): HP pemilik 393×780 dan 360×800
  normal: [[393, 780], [360, 800]].map(([w, h]) => ({ w, h, font: 'normal' })),
  kecil: [[320, 640], [360, 640]].map(([w, h]) => ({ w, h, font: 'normal' })),
  tablet: [[600, 960], [800, 1280], [1280, 800], [960, 600]].map(([w, h]) => ({ w, h, font: 'normal' })),
  huruf: ['besar', 'sangat-besar'].map((font) => ({ w: 360, h: 800, font })),
  // Kolom aktif tidak tertutup keypad (aturan cek tampilan): layar pendek, tablet mendatar pendek, huruf Sangat besar
  keypad: [
    { w: 320, h: 640, font: 'normal' },
    { w: 360, h: 640, font: 'normal' },
    { w: 960, h: 600, font: 'normal' },
    { w: 360, h: 800, font: 'sangat-besar' },
  ],
};
const groups = groupsAsked.length ? groupsAsked : Object.keys(GROUPS);

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

// ---------- 1. Data contoh di satu jendela, lalu disalin ----------
const seedCtx = await browser.createBrowserContext();
const seed = await seedCtx.newPage();
seed.on('dialog', (d) => d.accept());
await seed.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const click = (page, prefix, exact = false) =>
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
await seed.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await seed.evaluate(() => localStorage.clear());
await seed.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click(seed, 'Isi 13 produk contoh');
await sleep(800);
await seed.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
await sleep(800);
await click(seed, 'Isi transaksi contoh');
await sleep(1500);
// Belanja: dua produk Stok Menipis → Rencana → Mulai Belanja (satu diselesaikan untuk Riwayat, satu tetap berjalan)
const shop = async (finish) => {
  await seed.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
  await sleep(900);
  let n = 0;
  for (const box of await seed.$$('[role=checkbox]')) {
    if (n >= 2) break;
    if (await box.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0)) {
      await box.click();
      n++;
      await sleep(150);
    }
  }
  await click(seed, 'Masukkan ke Rencana Belanja');
  await sleep(600);
  await seed.goto(`${BASE}/r01`, { waitUntil: 'networkidle0' });
  await sleep(800);
  await click(seed, 'Mulai Belanja');
  await sleep(900);
  await click(seed, 'Mulai Belanja');
  await sleep(900);
  if (finish) {
    await click(seed, 'Selesaikan Belanja');
    await sleep(500);
    await click(seed, 'Selesaikan', true);
    await sleep(900);
  }
};
await shop(true);
await shop(false);
// Keranjang berisi 2 produk pcs yang stoknya ada (Keranjang, Pembayaran tidak kosong); bentuk draf = `CartDraft` (domain/keranjang.ts)
await seed.evaluate(() => {
  const items = JSON.parse(localStorage.getItem('db.products') || '[]')
    .filter((p) => p.unit !== 'kg' && !p.archivedAt && p.stock >= 2)
    .slice(0, 2)
    .map((p) => ({ productId: p.id, qty: 2, mode: 'sisa' }));
  localStorage.setItem('transaksi.keranjang', JSON.stringify({ items, updatedAt: new Date().toISOString() }));
});
const storage = await seed.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
const first = (key, pick = () => true) => {
  try {
    return JSON.parse(JSON.parse(storage)[key] || '[]').find(pick)?.id;
  } catch {
    return undefined;
  }
};
await seedCtx.close();

const productId = first('db.products');
const customerId = first('db.customers');
const sessionDone = first('db.shoppingSessions', (x) => x.status === 'SELESAI');
const orderId = first('db.orders');
const ROUTES = [
  '/u01', '/u02', '/u03', '/u04', '/b01',
  '/p01', '/p01?tab=menipis', '/p04', '/p05', '/p06', '/p12', '/p09', '/p09?contoh=1', '/p09?riwayat=1',
  '/t01', '/t02?contoh=8991234567890', productId && `/t03?id=${productId}`, '/t05', '/t05?pelanggan=1', '/t08', '/t10', '/t11', '/t12', '/t13', '/t14',
  '/t16', customerId && `/t17?pelanggan=${customerId}`, '/t19', '/t20',
  // Rincian Laporan: satu layar (RincianLaporanScreen) per `jenis`; tanpa jenis semuanya "Penjualan per Hari"
  '/l01', ...['harian', 'produk', 'hpp', 'beban', 'penyesuaian', 'masuk', 'keluar', 'pembelian'].map((jenis) => `/l03?jenis=${jenis}`),
  '/l07', '/l07?jenis=pemasukan', '/l07?jenis=pindah', '/l08?akun=QRIS&macam=cicilan', '/l09',
  '/r01?tab=rencana', '/r01?tab=sedang', '/r01?tab=riwayat', '/r02', '/r02-pilih', '/r04-cari', sessionDone && `/r04-stok?sesi=${sessionDone}`, '/r05-mulai',
  '/y01', '/y02', '/y03', customerId && `/y04?pelanggan=${customerId}`,
  '/pesanan', orderId && `/pesanan-nota?id=${orderId}`,
].filter(Boolean).filter((r) => !only || only.includes(r) || only.includes(r.split('?')[0]));

// ---------- 2. Sapuan: satu jendela per (mode × ukuran), berjalan paralel ----------
const combos = groups.flatMap((g) => GROUPS[g].flatMap((s) => ['klasik', 'modern'].map((mode) => ({ group: g, mode, ...s }))));
const issues = new Map(); // rute → [{combo, text}]
const record = (route, combo, text) => {
  if (!issues.has(route)) issues.set(route, []);
  issues.get(route).push(`${combo}: ${text}`);
};
const slug = (route) => route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '_').slice(0, 60);

async function sweep(c) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const tag = `${c.mode} ${c.w}×${c.h}${c.font === 'normal' ? '' : ` huruf ${c.font}`}`;
  // Tablet bukan "isMobile" (tanpa meta viewport sempit), HP ya
  await page.setViewport({ width: c.w, height: c.h, deviceScaleFactor: 1, isMobile: c.w < 600, hasTouch: true });
  await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
  await page.evaluate(
    (data, mode, font) => {
      localStorage.clear();
      for (const [k, v] of Object.entries(JSON.parse(data))) localStorage.setItem(k, v);
      localStorage.setItem('setting.tampilan', mode);
      localStorage.setItem('setting.ukuran-huruf', font);
    },
    storage,
    c.mode,
    c.font,
  );
  const dir = `shots/resp/${c.group}`;
  fs.mkdirSync(dir, { recursive: true });
  if (c.group === 'keypad') {
    await keypadPass(page, c, tag, dir);
    await ctx.close();
    return;
  }
  for (const route of ROUTES) {
    try {
      await page.goto(BASE + route, { waitUntil: 'networkidle0', timeout: 60000 });
      await sleep(900);
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n, 56), route);
      const text = await page.evaluate(() => document.body.innerText);
      const found = [];
      if (!res.endsWith(': OK')) found.push(res.slice(res.indexOf(': ') + 2));
      if (text.includes('Maaf, halaman ini tidak bisa ditampilkan')) found.push('halaman galat');
      // Tablet: tombol/kolom tidak lebih lebar dari isi halaman 600 dp (kecuali tombol header/tab selebar layar yang memang
      // berlatar penuh: dilaporkan juga supaya dinilai)
      if (c.w > 640) {
        const wide = await page.evaluate(() =>
          [...document.querySelectorAll('[role=button],input,[role=radiogroup],[role=tablist]')]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width > 602 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(e).pointerEvents !== 'none';
            })
            .map((e) => `${(e.getAttribute('aria-label') || e.innerText || e.tagName).replace(/\s+/g, ' ').slice(0, 28)} ${Math.round(e.getBoundingClientRect().width)}`),
        );
        if (wide.length) found.push(`melebar > 600: ${[...new Set(wide)].slice(0, 4).join(' | ')}`);
      }
      for (const f of found) record(route, tag, f);
      await page.screenshot({ path: `${dir}/${c.mode}-${c.w}x${c.h}${c.font === 'normal' ? '' : `-${c.font}`}-${slug(route)}.png` });
    } catch (e) {
      record(route, tag, `gagal dibuka: ${String(e.message).slice(0, 80)}`);
    }
  }
  await ctx.close();
}

// Halaman berformulir dengan Keypad Jumlah / Keypad Rupiah
const KEYPAD_ROUTES = ['/p04', '/p05', '/p06', '/p09', productId && `/t03?id=${productId}`, '/t08', '/l07', '/l07?jenis=pindah']
  .filter(Boolean)
  .filter((r) => !only || only.includes(r) || only.includes(r.split('?')[0]));

/**
 * Setiap kolom jumlah/rupiah (tombol berlabel "Nama: Rp…" / "Nama: 0 pcs") ditekan seperti jari (digulir ke layar dulu),
 * lalu: kolom itu harus utuh terlihat di bawah header dan di atas keypad (tombol angka teratas).
 */
async function keypadPass(page, c, tag, dir) {
  for (const route of KEYPAD_ROUTES) {
    try {
      await page.goto(BASE + route, { waitUntil: 'networkidle0', timeout: 60000 });
      await sleep(900);
      const count = await page.evaluate(() => {
        const isField = (e) => /: (Rp[\d.,]*|[\d.,¼½¾ ]+ (pcs|kg|gram)|[\d,]+ persen)/.test(e.getAttribute('aria-label') || '');
        // Kolom terkunci (ikon gembok `lock-outline`, kode 983873 di font ikon ringkas) memang tidak membuka keypad:
        // ditekan = penjelasan singkat (mis. Harga Beli sebelum Stok diisi), jadi tidak diperiksa di sini
        const lock = String.fromCodePoint(983873);
        const fields = [...document.querySelectorAll('[role=button]')].filter((e) => isField(e) && e.getClientRects().length && !(e.innerText || '').includes(lock));
        fields.forEach((e, i) => e.setAttribute('data-kolom-uji', String(i)));
        return fields.length;
      });
      if (!count) record(route, tag, 'tidak ada kolom keypad ditemukan');
      for (let i = 0; i < count; i++) {
        const handle = await page.$(`[data-kolom-uji="${i}"]`);
        if (!handle || !(await handle.evaluate((e) => e.getClientRects().length > 0))) continue;
        const name = await handle.evaluate((e) => (e.getAttribute('aria-label') || '').split(':')[0]);
        // Keypad kolom sebelumnya ditutup dulu, seperti pengguna: kolom berikutnya bisa berada di belakang keypad, dan
        // ketukan di sana mengenai tombol keypad, bukan kolom (temuan palsu pertama 23/11/2026)
        const closed = await click(page, 'Tutup keypad');
        if (closed) await sleep(500);
        await handle.click();
        await sleep(700);
        const res = await page.evaluate((idx) => {
          const field = document.querySelector(`[data-kolom-uji="${idx}"]`)?.getBoundingClientRect();
          // Tombol angka keypad yang terlihat (1–9): tepi atas keypad = tombol angka paling atas
          const keys = [...document.querySelectorAll('[role=button]')].filter((e) => /^[1-9]$/.test((e.innerText || '').trim()) && e.getClientRects().length && getComputedStyle(e).pointerEvents !== 'none');
          const keypadTop = keys.length ? Math.min(...keys.map((e) => e.getBoundingClientRect().top)) : null;
          // Bilah header = induk judul halaman (role heading)
          const header = document.querySelector('[role=heading]')?.parentElement?.getBoundingClientRect();
          return { top: field?.top, bottom: field?.bottom, keypadTop, headerBottom: header ? header.bottom : 0 };
        }, i);
        if (res.keypadTop == null) record(route, tag, `${name}: keypad tidak terbuka`);
        else if (res.bottom > res.keypadTop + 1 || res.top < res.headerBottom - 1)
          record(route, tag, `${name}: kolom tertutup (kolom ${Math.round(res.top)}–${Math.round(res.bottom)}, keypad mulai ${Math.round(res.keypadTop)}, header sampai ${Math.round(res.headerBottom)})`);
        if (i === 0) await page.screenshot({ path: `${dir}/${c.mode}-${c.w}x${c.h}${c.font === 'normal' ? '' : `-${c.font}`}-${slug(route)}.png` });
      }
    } catch (e) {
      record(route, tag, `gagal: ${String(e.message).slice(0, 80)}`);
    }
  }
}

const PARALLEL = 4;
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(PARALLEL, combos.length) }, async () => {
    while (next < combos.length) await sweep(combos[next++]);
  }),
);
await browser.close();

console.log(`${ROUTES.length} halaman × ${combos.length} kombinasi (${groups.join(', ')})`);
if (!issues.size) console.log('Semua OK');
for (const [route, list] of [...issues].sort()) {
  console.log(`\n${route}`);
  for (const l of list) console.log(`  ${l}`);
}
console.log(`\n${issues.size} halaman bermasalah`);
