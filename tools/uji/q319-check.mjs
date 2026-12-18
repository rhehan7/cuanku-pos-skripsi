// Log Q-319 + Q-322, 393 × 2 mode, data sendiri:
// (1) Dibayar dari Saldo QRIS: QRIS toko diatur → dialog [Selesaikan Belanja] punya "Dibayar dari"; pilih Saldo QRIS →
//     [Masukkan ke stok] → Barang Masuk tercatat dari QRIS → Rincian Pembelian menandai "· Saldo QRIS". Tanpa QRIS diatur,
//     pilihan tidak tampil.
// (2) Nota Pesanan dengan keranjang berisi barang lain → dialog [Kosongkan, lalu ubah pesanan] / [Lihat keranjang].
import puppeteer from 'puppeteer-core';
import { QRIS_TES } from './qris-tes.mjs';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const mode of ['klasik', 'modern']) {
  const tag = `${mode} @393`;
  const page = await (await browser.createBrowserContext()).newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, isMobile: true, hasTouch: true });
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
  const has = async (s) => (await text()).includes(s);
  const press = (l, exact = false) =>
    page.evaluate(
      (l, exact) => {
        const all = [...document.querySelectorAll('[aria-label]')].filter((e) => {
          const a = (e.getAttribute('aria-label') || '').replace(/\u2060/g, '');
          return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
        });
        all.at(-1)?.click();
        return all.length > 0;
      },
      l,
      exact,
    );
  const open = async (path) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1000);
  };
  const store = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), k);
  const shop = async () => {
    await open('/p01?tab=menipis');
    // Indomie dilewati: di data contoh tidak punya perkiraan harga, jadi Total Biaya kosong dan [Masukkan ke stok] terkunci
    for (const box of await page.$$('[role=checkbox]')) {
      const can = await box.evaluate((e) => e.getClientRects().length > 0 && !/^Pilih semua|Indomie|Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''));
      if (can) {
        await box.click();
        break;
      }
    }
    await press('Masukkan ke Rencana Belanja');
    await sleep(700);
    await open('/r01?tab=rencana');
    await press('Mulai Belanja', true);
    await sleep(1200);
    await press('Mulai Belanja', true);
    await sleep(1500);
    await press('Selesaikan Belanja', true);
    await sleep(700);
  };

  await open('/p01');
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await open('/p01');
  await press('Isi 13 produk contoh');
  await sleep(800);

  // (1a) Tanpa QRIS diatur → tidak ditanya
  await shop();
  ok(`${tag} tanpa QRIS diatur: dialog Selesaikan tanpa "Dibayar dari"`, (await has('Selesaikan belanja?')) && !(await has('Dibayar dari')));
  await press('Kembali', true);
  await sleep(500);
  // (1b) QRIS toko diatur (gambar uji, Log Q-410) → "Dibayar dari" tampil; pilih Saldo QRIS
  await page.evaluate((qris) => localStorage.setItem('setting.qris', qris), QRIS_TES);
  await open('/r01?tab=sedang');
  await press('Selesaikan Belanja', true);
  await sleep(700);
  ok(`${tag} QRIS diatur: dialog Selesaikan punya "Dibayar dari" [Kas Tunai | Saldo QRIS]`, (await has('Dibayar dari')) && (await has('Saldo QRIS')));
  await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].find((e) => (e.getAttribute('aria-label') || e.innerText || '').includes('Saldo QRIS'))?.click());
  await sleep(300);
  await press('Selesaikan', true);
  await sleep(1500);
  const session = (await store('db.shoppingSessions')).find((x) => x.status === 'SELESAI');
  ok(`${tag} belanja tersimpan "Dibayar dari" Saldo QRIS`, session?.paidFrom === 'QRIS', JSON.stringify(session));
  // Masukkan ke stok (per produk) → Barang Masuk dari QRIS
  await open('/r01?tab=riwayat');
  await press('Masukkan ke stok ');
  await sleep(1500);
  await press('Sesuaikan Stok', true);
  await sleep(1500);
  const adj = (await store('db.stockAdjustments')).filter((a) => a.shoppingItemId);
  ok(`${tag} Barang Masuk dari belanja itu tercatat dari Saldo QRIS`, adj.length > 0 && adj.every((a) => a.cashAccount === 'QRIS'), JSON.stringify(adj.map((a) => a.cashAccount)));
  await open('/l06-pembelian?jenis=pembelian&p=bulan-ini');
  ok(`${tag} Rincian Pembelian menandai "· Saldo QRIS"`, await has('· Saldo QRIS'));

  // (2) Nota Pesanan dengan keranjang berisi barang lain
  const products = await store('db.products');
  await page.evaluate(
    (a, b) => {
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: a, qty: 1, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
      localStorage.setItem(
        'db.orders',
        JSON.stringify([{ id: 'o1', number: 'PSN-261119-01', customerId: 'c1', customerName: 'Bu Siti', items: [{ productId: b, qty: 2, mode: 'sisa' }], lines: [{ name: 'Gula', qtyText: '2 pcs', amount: 4000 }], total: 4000, createdAt: new Date().toISOString(), status: 'MENUNGGU' }]),
      );
    },
    products[0].id,
    products[1].id,
  );
  await open('/pesanan-nota?id=o1');
  await press('Ubah Pesanan', true);
  await sleep(700);
  ok(`${tag} Nota Pesanan + keranjang berisi → dialog dengan Kosongkan / Lihat keranjang`, (await has('Keranjang masih berisi barang lain')) && (await has('Lihat keranjang')) && (await has('Kosongkan, lalu ubah pesanan')));
  await press('Lihat keranjang', true);
  await sleep(1000);
  ok(`${tag} [Lihat keranjang] → Keranjang, isi keranjang tidak berubah`, page.url().includes('/t05') && (await store('transaksi.keranjang')).items?.[0]?.productId === products[0].id, page.url());
  await open('/pesanan-nota?id=o1');
  await press('Ubah Pesanan', true);
  await sleep(700);
  await press('Kosongkan, lalu ubah pesanan', true);
  await sleep(1200);
  const cart = await store('transaksi.keranjang');
  ok(`${tag} [Kosongkan, lalu ubah pesanan] → keranjang berisi pesanan, ke Catat Transaksi`, page.url().includes('/t01') && cart.items?.length === 1 && cart.items[0].productId === products[1].id, page.url());
  await page.close();
}
console.log(out.join('\n'));
await browser.close();
