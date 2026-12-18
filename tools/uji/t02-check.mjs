// Uji alur T-02 Scan barcode, 2 ukuran × 2 mode (argumen `one` = 393 saja). Chrome headless tidak punya kamera, jadi
// hasil scan memakai halaman contoh `/t02?contoh=<angka>` (diproses seolah terbaca); halaman kamera sungguhan cukup
// dicek tidak diam (izin / kamera tidak bisa dibuka dijelaskan) dan jalan lainnya berfungsi.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';
const KOPI = 'Scan — contoh barcode dikenal';
const ASING = 'Scan — contoh Barcode Tidak Dikenal';

for (const [w, h] of one ? [[393, 780]] : [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const has = async (s) => (await text()).includes(s);
    const press = (l) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[aria-label]')]
          .filter((e) => e.getClientRects().length)
          .find((e) => (e.getAttribute('aria-label') || '').replace(/⁠/g, '').replace(/ /g, ' ').startsWith(l));
        e?.click();
        return !!e;
      }, l);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const cart = () => page.evaluate(() => JSON.parse(localStorage.getItem('transaksi.keranjang') || '{"items":[]}').items);
    // Buka entri Pratinjau (tumpukan halaman sama seperti dari aplikasi: Pratinjau → Scan → Isi Jumlah)
    const fromPreview = async (title) => {
      await open('/');
      await press(title);
      await sleep(2000);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    await page.evaluate(() => localStorage.removeItem('transaksi.keranjang'));

    // Dari Catat Transaksi: [Scan] membuka kamera; tanpa kamera tetap ada penjelasan + [Cari Manual]
    await open('/u01');
    await press('Catat Transaksi');
    await sleep(1300);
    await press('Scan');
    await sleep(2500);
    const t = await text();
    ok(`${tag} [Scan] → halaman Scan Barcode`, page.url().includes('/t02') && t.includes('Scan Barcode'));
    ok(
      `${tag} tanpa kamera tidak diam`,
      t.includes('Izinkan kamera') || t.includes('Kamera tidak bisa dibuka') || t.includes('Arahkan kamera'),
      t.split('\n').slice(0, 6).join(' | '),
    );
    await layout(`${tag} T-02 kamera`);
    await press('Cari Manual');
    await sleep(1200);
    const focused = await page.evaluate(() => document.activeElement?.tagName === 'INPUT' && (document.activeElement.getAttribute('aria-label') || '').startsWith('Cari produk'));
    ok(`${tag} [Cari Manual] → kembali, kolom cari aktif`, page.url().endsWith('/t01') && focused);

    // Barcode dikenal, belum di keranjang → Isi Jumlah (halaman Scan diganti)
    await fromPreview(KOPI);
    ok(`${tag} dikenal → Isi Jumlah Kopi`, page.url().includes('/t03') && (await has('Kopi ABC Susu')) && !(await has('di-scan lagi')));
    await press('2');
    await sleep(300);
    await press('Tambah ke Keranjang');
    await sleep(1300);
    ok(`${tag} ditambah 2 pcs, kembali tanpa halaman Scan`, !page.url().includes('/t02') && !page.url().includes('/t03') && (await cart())[0]?.qty === 2);

    // Di-scan lagi → Isi Jumlah mode ubah, jumlah langsung +1 dengan penjelasan
    await fromPreview(KOPI);
    ok(`${tag} di-scan lagi → mode ubah + keterangan`, page.url().includes('ubah=1') && (await has('Produk ini di-scan lagi')) && (await has('2 pcs jadi 3 pcs')));
    await layout(`${tag} T-03 di-scan lagi`);
    await press('Simpan');
    await sleep(1300);
    ok(`${tag} [Simpan] → jumlah 3 pcs, tetap satu baris`, (await cart()).length === 1 && (await cart())[0]?.qty === 3);

    // Tidak dikenal → dialog [Scan Ulang] / [Cari Manual]
    await fromPreview(ASING);
    ok(
      `${tag} tidak dikenal → dialog`,
      (await has('Barcode Tidak Dikenal')) && (await has('8991234567890 belum terdaftar di produk mana pun.')) && (await has('Mungkin ini produk baru atau barcodenya belum diisi di produknya?')),
    );
    await layout(`${tag} T-02 tidak dikenal`);
    await press('Scan Ulang');
    await sleep(600);
    ok(`${tag} [Scan Ulang] → dialog tertutup, tetap di Scan`, !(await has('Barcode Tidak Dikenal')) && page.url().includes('/t02'));

    // Produk habis → dijelaskan
    await open('/t02?contoh=089686010947');
    await sleep(1200);
    ok(`${tag} produk habis → dijelaskan`, (await has('Stok habis')) && (await has('Indomie Goreng habis, jadi belum bisa dijual.')));

    // Form produk: keterangan ajakan scan (Log Q-38), [Scan barcode] → Scan mode produk, [Ketik Manual] kembali
    await open('/p04');
    // Modern: keterangan kolom tampil saat kolom aktif (Log Q-257 b)
    // Kolom Barcode berkeypad (Log Q-532): menekannya membuka keypad dan keterangannya
    await page.evaluate((l) => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l))?.click(), 'Barcode: ');
    await sleep(300);
    ok(`${tag} P-04 keterangan Barcode ajak scan`, await has('Tekan Scan barcode untuk memindai pakai kamera'));
    await press('Scan barcode');
    await sleep(2000);
    ok(`${tag} P-04 [Scan barcode] → Scan untuk produk`, page.url().includes('/t02') && page.url().includes('untuk=produk') && (await has('Ketik Manual')));
    await press('Ketik Manual');
    await sleep(1200);
    ok(`${tag} [Ketik Manual] → kembali ke Tambah Produk`, page.url().endsWith('/p04'));

    await ctx.close();
  }
}
await browser.close();
console.log(out.join('\n'));
