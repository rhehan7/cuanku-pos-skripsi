// Log Q-285: pratinjau Pesanan lewat WhatsApp, 393 & 360 × Klasik & Modern. Keranjang + pelanggan → [Simpan Pesanan] →
// Nota Pesanan (BELUM DIBAYAR, stok tidak berubah, keranjang kosong) → daftar Pesanan → [Bayar Sekarang] → Keranjang →
// Pembayaran → tersimpan, pesanan hilang; pesanan kedua → [Batalkan Pesanan]. Pakai: node q285-check.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { QRIS_TES } from './qris-tes.mjs';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const press = (label, exact = false) =>
      page.evaluate(
        (l, exact) => {
          const all = [...document.querySelectorAll('[role=button]')].filter((e) => {
            const a = (e.getAttribute('aria-label') || e.innerText || '').trim();
            return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
          });
          all.at(-1)?.click();
          return all.length > 0;
        },
        label,
        exact,
      );
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    const layout = async (name) => {
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), name);
      ok(`tata letak ${res}`, res.endsWith(': OK'));
    };
    const store = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), k);
    // Pesanan yang belum dibayar (tabel orders; versi web di kunci db.orders, Log Q-294)
    const openOrders = async () => ((await store('db.orders')) || []).filter((o) => o.status === 'MENUNGGU');
    await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
    await page.evaluate(
      (m, qris) => {
        localStorage.setItem('setting.tampilan', m);
        // QRIS toko terpasang (gambar uji, Log Q-410): nota pesanan memuat gambar QRIS
        localStorage.setItem('setting.qris', qris);
      },
      mode,
      QRIS_TES,
    );
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(800);
    await press('Isi 13 produk contoh');
    await sleep(800);
    // Pelanggan ber-No. HP + keranjang 2 barang
    const fill = () =>
      page.evaluate(() => {
        const ps = JSON.parse(localStorage.getItem('db.products'));
        const cs = JSON.parse(localStorage.getItem('db.customers') || '[]');
        let c = cs.find((x) => x.name === 'Bu Siti');
        if (!c) {
          c = { id: 'uji-siti', name: 'Bu Siti', phone: '081234567890', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
          localStorage.setItem('db.customers', JSON.stringify([...cs, c]));
        }
        const id = (n) => ps.find((p) => p.name === n).id;
        localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Kopi ABC Susu'), qty: 2, mode: 'sisa' }, { productId: id('Gula Pasir'), qty: 500, mode: 'sisa' }], customerId: c.id, updatedAt: new Date().toISOString() }));
      });
    await fill();
    const stockBefore = (await store('db.products')).map((p) => p.stock).join();
    await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await layout(`Keranjang [Simpan Pesanan] ${tag}`);
    ok(`${tag} Keranjang: [Simpan Pesanan]`, await press('Simpan Pesanan', true));
    await sleep(1500);
    let t = await text();
    const orders = (await openOrders()) || [];
    ok(`${tag} Nota Pesanan: BELUM DIBAYAR, nomor PSN, pelanggan, barang, total`, page.url().includes('/pesanan-nota') && /Pesanan · Belum dibayar/i.test(t) && /PSN-\d{6}-01/.test(t) && t.includes('Bu Siti') && t.includes('Kopi ABC Susu') && orders.length === 1, t.slice(0, 300));
    ok(`${tag} stok tidak berubah, keranjang kosong`, (await store('db.products')).map((p) => p.stock).join() === stockBefore && !(await store('transaksi.keranjang')));
    await layout(`Nota Pesanan ${tag}`);
    if (w === 393) await page.screenshot({ path: `shots/q285-nota-${mode}.png`, fullPage: true });
    // Nota: patokan harga + QRIS toko (gambar QRIS uji dipasang di awal); [Kirim ke WhatsApp] = gambar lewat menu berbagi HP,
    // di web dijelaskan (Log Q-285, pemilik 19/11/2026)
    // QRIS hanya ikut di gambar yang dikirim (pemilik 19/11/2026), di layar cukup keterangannya
    ok(
      `${tag} nota: "dibayar tunai" + QRIS tidak di layar, hanya keterangan`,
      t.includes('Silahkan dibayar tunai saat mengambil barang.') && !t.includes('lewat QRIS berikut') && t.includes('Gambar QRIS toko ikut di bawah nota saat dikirim'),
    );
    await press('Kirim ke WhatsApp', true);
    await sleep(700);
    ok(`${tag} Kirim ke WhatsApp di web → dijelaskan (hanya di HP)`, (await text()).includes('Kirim nota pesanan hanya bisa di HP.'));
    // Ubah Pesanan lalu Kembali tanpa menyimpan (pemilik 19/11/2026): keranjang dikosongkan, pesanan tetap, bisa diubah lagi
    const number = (await openOrders())[0].number;
    await press('Ubah Pesanan', true);
    await sleep(1300);
    ok(`${tag} Ubah Pesanan → Catat Transaksi, isi pesanan di keranjang`, page.url().includes('/t01') && (await store('transaksi.keranjang'))?.items.length === 2);
    await press('Kembali', true);
    await sleep(1300);
    t = await text();
    ok(
      `${tag} Kembali tanpa simpan → nota pesanan, keranjang kosong + dijelaskan`,
      page.url().includes('/pesanan-nota') && !(await store('transaksi.keranjang')) && t.includes('tidak diubah dan belum dibayar') && (await openOrders())[0].items.length === 2,
      page.url(),
    );
    // Ubah lagi (tidak ditolak) → tambah Teh Botol lewat Isi Jumlah → Keranjang [Simpan Perubahan] → kembali ke nota asal
    await press('Ubah Pesanan', true);
    await sleep(1300);
    ok(`${tag} Ubah Pesanan lagi tidak ditolak`, page.url().includes('/t01'));
    await press('Teh Botol 450 ml');
    await sleep(1300);
    await press('1', true);
    await sleep(200);
    await press('Tambah ke Keranjang', true);
    await sleep(1200);
    await press('Lihat Keranjang');
    await sleep(1300);
    ok(`${tag} Keranjang: [Simpan Perubahan]`, await press('Simpan Perubahan', true));
    await sleep(1600);
    const edited = (await openOrders()) || [];
    t = await text();
    ok(
      `${tag} pesanan yang sama diperbarui (nomor tetap, 3 barang), kembali ke nota asal`,
      edited.length === 1 && edited[0].number === number && edited[0].items.length === 3 && t.includes('Teh Botol') && page.url().includes('/pesanan-nota') && t.includes('tersimpan'),
      JSON.stringify(edited.map((o) => [o.number, o.items.length])) + ' ' + page.url(),
    );
    // Kembali dari nota = halaman sebelum nota (bukan Catat Transaksi / nota kedua)
    await press('Kembali', true);
    await sleep(1200);
    ok(`${tag} Kembali dari nota → tidak ada nota kedua / Catat Transaksi berisi pesanan`, !page.url().includes('/pesanan-nota') && !(await store('transaksi.keranjang')), page.url());
    // Daftar Pesanan
    await page.goto(`${BASE}/pesanan`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    t = await text();
    // Gaya Riwayat Transaksi (Log Q-297): pita tanggal Hari ini + baris jam · nomor, nama · total
    ok(`${tag} daftar Pesanan: pita Hari ini, nomor PSN, Bu Siti`, /Hari ini/.test(t) && /PSN-\d{6}-01/.test(t) && t.includes('Bu Siti'), t.slice(0, 300));
    await layout(`Daftar Pesanan ${tag}`);
    if (w === 393) await page.screenshot({ path: `shots/q285-daftar-${mode}.png` });
    // Bayar Sekarang → langsung Pembayaran (pemilik 19/11/2026); Kembali tanpa bayar → nota, keranjang kosong lagi
    // Label baris diawali jam (gaya Riwayat), jadi baris dicari dari nama pelanggan di dalam labelnya
    await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').includes('Bu Siti'))?.click());
    await sleep(1000);
    await layout(`Nota Pesanan panel bawah ${tag}`);
    if (w === 393) await page.screenshot({ path: `shots/q285-nota2-${mode}.png` });
    await press('Bayar Sekarang', true);
    await sleep(1500);
    ok(`${tag} Bayar Sekarang → langsung Pembayaran`, page.url().includes('/t08') && (await store('transaksi.keranjang'))?.items.length === 3, page.url());
    await press('Kembali', true);
    await sleep(1300);
    ok(
      `${tag} Kembali dari Pembayaran tanpa bayar → nota, keranjang kosong, "belum dibayar"`,
      page.url().includes('/pesanan-nota') && !(await store('transaksi.keranjang')) && (await text()).includes('belum dibayar.') && ((await openOrders()) || []).length === 1,
      page.url(),
    );
    await press('Bayar Sekarang', true);
    await sleep(1500);
    await press('Uang Pas', true);
    await sleep(300);
    await press('Simpan Transaksi', true);
    await sleep(1600);
    ok(`${tag} tersimpan → Layar Nota, pesanan hilang dari daftar`, page.url().includes('/t10') && ((await openOrders()) || []).length === 0, page.url());
    // Tidak dihapus: status DIBAYAR + transaksi yang membayarnya (Log Q-294)
    const paidRow = ((await store('db.orders')) || []).find((o) => o.status === 'DIBAYAR');
    const txIds = ((await store('db.transactions')) || []).map((x) => x.id);
    ok(`${tag} pesanan dibayar tersimpan DIBAYAR + nomor transaksinya`, !!paidRow && txIds.includes(paidRow.transactionId), JSON.stringify(paidRow?.status));

    // Keranjang biasa (bukan pesanan) tetap tersimpan setelah keluar dari Catat Transaksi
    await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products'));
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: ps[0].id, qty: 1, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
    });
    await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
    await sleep(900);
    await press('Catat Transaksi');
    await sleep(1200);
    await press('Kembali', true);
    await sleep(1000);
    ok(`${tag} keranjang biasa tetap tersimpan setelah keluar Catat Transaksi`, (await store('transaksi.keranjang'))?.items.length === 1);
    await page.evaluate(() => localStorage.removeItem('transaksi.keranjang'));

    // Ketuk ganda [Simpan Pesanan] → satu pesanan saja
    await fill();
    await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('[role=button]')].find((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim() === 'Simpan Pesanan');
      b?.click();
      b?.click();
    });
    await sleep(1500);
    ok(`${tag} ketuk ganda [Simpan Pesanan] → satu pesanan`, ((await openOrders()) || []).length === 1);

    // Pelanggan sama memesan lagi → dialog gabung / baru
    await fill();
    await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await press('Simpan Pesanan', true);
    await sleep(900);
    t = await text();
    ok(`${tag} pelanggan yang sama → dialog "sudah punya pesanan" (gabung / baru)`, t.includes('Bu Siti sudah punya pesanan') && t.includes('Buat pesanan baru'));
    await layout(`Dialog gabung ${tag}`);
    if (w === 393) await page.screenshot({ path: `shots/q285-gabung-${mode}.png` });
    await press('Gabungkan ke PSN');
    await sleep(1200);
    const merged = await store('transaksi.keranjang');
    ok(`${tag} Gabungkan → keranjang berisi gabungan (jumlah dijumlahkan), tombol Simpan Perubahan`, merged?.items.length === 2 && merged.items[0].qty === 4 && (await press('Simpan Perubahan', true)), JSON.stringify(merged?.items));
    await sleep(1500);
    const afterMerge = (await openOrders()) || [];
    ok(`${tag} gabungan tersimpan di pesanan yang sama`, afterMerge.length === 1 && afterMerge[0].items[0].qty === 4 && page.url().includes('/pesanan-nota'), JSON.stringify(afterMerge.map((o) => o.items)));
    await fill();
    await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await press('Simpan Pesanan', true);
    await sleep(900);
    await press('Buat pesanan baru', true);
    await sleep(1500);
    ok(`${tag} Buat pesanan baru → dua pesanan`, ((await openOrders()) || []).length === 2);

    // [Batalkan] di header → dialog → dihapus
    await press('Batalkan pesanan', true);
    await sleep(700);
    // Dua tombol dialog sama tinggi (layout-check ikut membandingkan tombol halaman di belakang dialog, jadi dicek langsung)
    const dlg = await page.evaluate(() => [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length).slice(-2).map((e) => Math.round(e.getBoundingClientRect().height)));
    ok(`${tag} dialog Batalkan: [Kembali] dan [Batalkan Pesanan] sama tinggi`, dlg.length === 2 && dlg[0] === dlg[1], JSON.stringify(dlg));
    await press('Batalkan Pesanan', true);
    await sleep(1200);
    ok(`${tag} [Batalkan] di header → pesanan hilang dari daftar, tersimpan DIBATALKAN`, ((await openOrders()) || []).length === 1 && ((await store('db.orders')) || []).some((o) => o.status === 'DIBATALKAN'));
    await page.evaluate(() => localStorage.removeItem('db.orders'));
    // Tanpa pelanggan → dijelaskan, tidak tersimpan
    await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products'));
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: ps[0].id, qty: 1, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
    });
    await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await press('Simpan Pesanan', true);
    await sleep(900);
    ok(`${tag} tanpa pelanggan → dijelaskan, pesanan tidak dibuat`, (await text()).includes('atas nama pemesan') && ((await openOrders()) || []).length === 0);
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
