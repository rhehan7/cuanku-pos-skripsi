// Keypad tertutup saat kontrol lain ditekan (pemilik 03/11/2026), semua halaman ber-keypad. Klasik & Modern @393.
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);

for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const press = (l, x = false) =>
    page.evaluate((l, x) => { const e = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l))); e?.click(); return !!e; }, l, x);
  // Keypad terbuka = tombol angka "7" terlihat di layar. Bukan tombol [Tutup]: sejak 19/11/2026 (Log Q-322) tombol tutup keypad
  // berlabel sama dengan tombol tutup lembar pilihan, dan keypad yang tertutup tetap ada di luar layar
  const inView = '(e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && e.getClientRects().length > 0; }';
  const keypadOpen = () => page.evaluate((inView) => [...document.querySelectorAll('[role=button]')].some((e) => e.getAttribute('aria-label') === '7' && eval(inView)(e)), inView);
  const open = async (path) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1000);
  };
  // Buka kolom `field`, tekan kontrol `other`, periksa keypad tertutup (atau tetap terbuka bila `stay`)
  const check = async (name, field, other, { stay = false, exact = false, after } = {}) => {
    await press(field);
    await sleep(500);
    const was = await keypadOpen();
    const found = await press(other, exact);
    await sleep(600);
    const now = await keypadOpen();
    ok(`${mode} ${name}`, was && found && (stay ? now : !now), `terbuka=${was}, tombol=${found}, sesudah=${now}`);
    if (after) await after();
  };
  // Tutup lembar pilihan: tombol [Tutup] yang terlihat di layar (bukan tombol tutup keypad yang tersembunyi di luar layar)
  const closeSheet = async () => {
    await page.evaluate((inView) => [...document.querySelectorAll('[aria-label="Tutup"]')].filter(eval(inView)).at(-1)?.click(), inView);
    await sleep(500);
  };

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await open('/p01');
  await press('Isi 13 produk contoh');
  await sleep(1000);
  const gula = await page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === 'Gula Pasir')?.id);

  // P-04 Tambah Produk
  await open('/p04');
  await check('P-04 Stok Minimum → kolom Kategori', 'Stok Minimum', 'Kategori', { after: closeSheet });
  await check('P-04 Harga Jual → Tambah Foto', 'Harga Jual', 'Tambah Foto');
  await check('P-04 Stok Minimum → Satuan berat', 'Stok Minimum', 'berat, ');
  await check('P-04 Stok Saat Ini (kg) → [gram] milik kolomnya: keypad tetap', 'Stok Saat Ini', 'gram', { stay: true, exact: true });

  // P-06 Edit Produk
  await open(`/p06?id=${gula}`);
  await check('P-06 Harga Jual → Tambah Foto', 'Harga Jual', 'Tambah Foto');
  await check('P-06 Stok Minimum → kolom Kategori', 'Stok Minimum', 'Kategori', { after: closeSheet });

  // P-05 Pengaturan Harga (contoh)
  await open('/p05');
  await check('P-05 Jumlah beli → Tambah Harga Paket', 'Jumlah beli', 'Tambah Harga Paket', { exact: true });
  await check('P-05 Harga paket → Hapus paket', 'Harga paket', 'Hapus paket 1');

  // P-09 Sesuaikan Stok
  await open(`/p09?id=${gula}`);
  await check('P-09 Jumlah → Alasan', 'Jumlah', 'Alasan', { after: closeSheet });
  await check('P-09 Jumlah → Jenis Kurang', 'Jumlah', 'Kurang', { exact: true });

  // U-02 Pengaturan Toko: kolom persen MDR (bila tampil) → pilihan pembulatan
  await open('/u02');
  const mdr = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith('Persentase')));
  if (mdr) await check('U-02 Persentase MDR → pilihan Pembulatan harga', 'Persentase', 'Pembulatan harga', { after: closeSheet });
  else out.push(`INFO  ${mode} U-02: kolom persen tidak tampil di keadaan ini`);
  await ctx.close();
}
console.log(out.join('\n'));
await browser.close();
