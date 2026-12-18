// Uji tumpukan halaman (CLAUDE.md, temuan pemilik 05/11/2026): ketukan ganda pada tombol yang membuka halaman tidak boleh
// membuka halaman yang sama dua kali; satu kali Kembali langsung ke halaman sebelumnya. 393, Klasik + Modern.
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
  // Ketukan ganda: dua klik berturut-turut pada tombol terlihat yang namanya diawali `label`
  const dbl = (label) =>
    page.evaluate((l) => {
      const e = [...document.querySelectorAll('[aria-label]')].filter((x) => x.getClientRects().length).find((x) => (x.getAttribute('aria-label') || '').startsWith(l));
      e?.click();
      e?.click();
      return !!e;
    }, label);
  const path = () => new URL(page.url()).pathname;
  const check = async (name, label, expectPath) => {
    const before = path();
    const found = await dbl(label);
    await sleep(1800);
    const opened = path();
    await page.goBack();
    await sleep(1500);
    ok(`${mode} ${name}: ketuk ganda → ${expectPath}, Kembali 1× → ${before}`, found && opened === expectPath && path() === before, `${opened} → ${path()}`);
    return found;
  };

  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(800);
  await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
  await sleep(800);

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await check('Pratinjau → Dashboard', 'Dashboard', '/u01');
  // Masuk Dashboard sekali (ketuk biasa) untuk memeriksa tile-nya
  await dbl('Dashboard');
  await sleep(1800);
  await check('tile Kelola Produk & Stok', 'Kelola Produk & Stok', '/p01');
  await check('tile Catat Transaksi', 'Catat Transaksi', '/t01');
  await page.goto(`${BASE}/t01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await check('Catat Transaksi → Scan', 'Scan', '/t02');
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await check('Kelola Produk → Tambah Produk', 'Tambah Produk', '/p04');

  // ← Kembali di header diketuk ganda: mundur satu halaman saja (Kelola Produk → Tambah Produk → ← ← → Kelola Produk)
  await dbl('Tambah Produk');
  await sleep(1800);
  await dbl('Kembali');
  await sleep(2000);
  ok(`${mode} ← Kembali ketuk ganda → mundur satu halaman`, path() === '/p01', path());

  // Tombol simpan diketuk ganda: tersimpan sekali (Barang Masuk 5 pcs Kopi, stok 25 → 30, bukan 35)
  const product = (n) => page.evaluate((n) => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === n && !p.archivedAt), n);
  const press = (l, exact = false) =>
    page.evaluate(
      (l, x) => {
        const e = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l)));
        e?.click();
      },
      l,
      exact,
    );
  const kopi = await product('Kopi ABC Susu');
  await page.goto(`${BASE}/p09?id=${kopi.id}`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await press('Jumlah');
  await sleep(300);
  await page.keyboard.type('5');
  await press('Tutup keypad', true);
  await sleep(300);
  await press('Alasan');
  await sleep(500);
  await press('Barang Masuk');
  await sleep(800);
  await press('Total Biaya Pembelian');
  await sleep(300);
  await page.keyboard.type('10000');
  await press('Tutup keypad', true);
  await sleep(300);
  await page.evaluate(() => {
    const e = [...document.querySelectorAll('[aria-label="Sesuaikan Stok"]')].filter((x) => x.getClientRects().length).pop();
    e?.click();
    e?.click();
  });
  await sleep(2000);
  // Layar kesalahan (Log Q-101 b): halaman yang error diganti layar ini, [Kembali ke halaman sebelumnya] berfungsi
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await press('Layar kesalahan');
  await sleep(2000);
  const galat = await page.evaluate(() => document.body.innerText.includes('Maaf, halaman ini tidak bisa ditampilkan'));
  await press('Kembali ke halaman sebelumnya', true);
  await sleep(1500);
  ok(`${mode} halaman error → layar kesalahan, Kembali → Pratinjau`, galat && path() === '/', path());

  ok(`${mode} [Sesuaikan Stok] ketuk ganda → tersimpan sekali`, (await product('Kopi ABC Susu')).stock === kopi.stock + 5, `${kopi.stock} → ${(await product('Kopi ABC Susu')).stock}`);
  await ctx.close();
}
await browser.close();
console.log(out.join('\n'));
