// Bug audit terarah 07/12/2026 yang letaknya di layar (docs/Audit_Bug_Terarah.md), 393 × Klasik & Modern:
// A2 harga pesanan mengikuti nota, A3 ubah pesanan → bayar → kembali, A4 harga sendiri Rp0, B1 pesanan dibayar atas nama lain,
// B4 hapus pelanggan yang punya pesanan. Pakai: node audit-layar-check.mjs (Metro 8081 menyala)
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log(`${cond ? 'OK    ' : 'GAGAL '}${name}${cond ? '' : ` ${typeof info === 'string' ? info : JSON.stringify(info)}`}`);
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

/** Toko baru: 13 produk contoh, 2 pelanggan, keranjang 2 Kopi ABC Susu atas nama Bu Siti. */
async function open(mode) {
  const page = await (await browser.createBrowserContext()).newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const press = (label, exact = true) =>
    page.evaluate(
      (l, exact) => {
        const all = [...document.querySelectorAll('[role=button],[role=radio],[role=checkbox],[role=tab]')].filter((e) => {
          const a = (e.getAttribute('aria-label') || e.innerText || '').replace(/\u2060/g, '').trim();
          return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
        });
        all.at(-1)?.click();
        return all.length > 0;
      },
      label,
      exact,
    );
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
  const store = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), k);
  const go = async (p) => {
    await page.goto(`${BASE}${p}`, { waitUntil: 'networkidle0', timeout: 180000 });
    await sleep(1200);
  };
  await go('/p01');
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await go('/p01');
  await press('Isi 13 produk contoh', false);
  await sleep(900);
  await page.evaluate(() => {
    const at = new Date().toISOString();
    localStorage.setItem('db.customers', JSON.stringify(['Bu Siti', 'Pak Eko'].map((name, i) => ({ id: `uji-${i}`, name, phone: null, createdAt: at, updatedAt: at }))));
    const id = JSON.parse(localStorage.getItem('db.products')).find((p) => p.name === 'Kopi ABC Susu').id;
    localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id, qty: 2, mode: 'sisa' }], customerId: 'uji-0', updatedAt: at }));
  });
  const orders = async () => ((await store('db.orders')) ?? []).map((o) => ({ number: o.number, status: o.status, qty: o.items.map((i) => i.qty).join('+') }));
  const saveOrder = async () => {
    await go('/t05');
    await press('Simpan Pesanan');
    await sleep(1600);
  };
  return { page, press, text, store, go, orders, saveOrder, close: () => page.browserContext().close() };
}

for (const mode of ['klasik', 'modern']) {
  // A3. Ubah Pesanan → Lanjut Bayar → kembali: tetap mengubah pesanan yang sama
  {
    const { page, press, text, orders, saveOrder, close } = await open(mode);
    await saveOrder();
    await press('Ubah Pesanan');
    await sleep(1400);
    await press('Lihat Keranjang', false);
    await sleep(1400);
    await press('Lanjut Bayar');
    await sleep(1400);
    ok(`${mode}: A3 sampai di Pembayaran`, page.url().includes('/t08'), page.url());
    await press('Kembali');
    await sleep(1400);
    const t = await text();
    ok(`${mode}: A3 kembali dari Pembayaran = [Simpan Perubahan]`, /Simpan Perubahan/.test(t) && !/Simpan Pesanan/.test(t), page.url());
    await press('Simpan Perubahan');
    await sleep(1600);
    const list = await orders();
    ok(`${mode}: A3 pesanan tetap satu, tetap 2 pcs`, list.length === 1 && list[0].qty === '2', list);
    await close();
  }

  // A2. Harga dinaikkan sesudah pesanan disimpan: dibayar sesuai nota
  {
    const { page, press, store, saveOrder, go, close } = await open(mode);
    await saveOrder();
    const url = page.url().replace(BASE, '');
    const total = (await store('db.orders'))?.[0]?.total;
    await page.evaluate(() => localStorage.setItem('db.products', JSON.stringify(JSON.parse(localStorage.getItem('db.products')).map((p) => (p.name === 'Kopi ABC Susu' ? { ...p, price: p.price + 700, packages: [] } : p)))));
    await go(url);
    await press('Bayar Sekarang');
    await sleep(1500);
    const item = (await store('transaksi.keranjang'))?.items?.[0];
    ok(`${mode}: A2 keranjang memakai harga nota`, total > 0 && item?.customPrice === total, { total, item });
    await close();
  }

  // B1. Pesanan Bu Siti dibayar hutang atas nama Pak Eko: pesanan selesai
  {
    const { page, press, store, orders, saveOrder, close } = await open(mode);
    await saveOrder();
    await press('Bayar Sekarang');
    await sleep(1500);
    await press('Hutang');
    await sleep(700);
    await press('Pelanggan:', false);
    await sleep(900);
    await press('Pak Eko', false);
    await sleep(900);
    await press('Simpan sebagai Hutang');
    await sleep(900);
    await press('Simpan');
    await sleep(2000);
    const tx = (await store('db.transactions')) ?? [];
    ok(`${mode}: B1 transaksi tersimpan atas nama Pak Eko`, tx.length === 1 && tx[0].customerId === 'uji-1', { url: page.url(), n: tx.length });
    ok(`${mode}: B1 pesanannya selesai`, !(await orders()).some((o) => o.status === 'MENUNGGU'), await orders());
    await close();
  }

  // A4. Harga sendiri dikosongkan (Rp0) ditolak dengan penjelasan
  {
    const { page, press, text, store, go, close } = await open(mode);
    await page.evaluate(() => localStorage.removeItem('transaksi.keranjang'));
    await go('/t01');
    await press('Kopi ABC Susu', false);
    await sleep(1400);
    await press('1');
    await sleep(300);
    await press('Tentukan harga sendiri');
    await sleep(900);
    await press('Kosongkan');
    await sleep(500);
    await press('Tambah ke Keranjang');
    await sleep(1200);
    ok(`${mode}: A4 harga kosong tidak masuk keranjang`, !((await store('transaksi.keranjang'))?.items?.length > 0));
    ok(`${mode}: A4 alasannya dijelaskan`, /Isi harganya dulu/.test(await text()), (await text()).slice(0, 200));
    await close();
  }

  // B4. Pelanggan yang masih punya pesanan tidak bisa dihapus, dan dijelaskan
  {
    const { press, text, store, go, saveOrder, close } = await open(mode);
    await saveOrder();
    await go('/t20');
    await press('Bu Siti', false);
    await sleep(900);
    await press('Hapus', false);
    await sleep(900);
    await press('Hapus', false);
    await sleep(600);
    ok(`${mode}: B4 dijelaskan`, /masih punya pesanan yang belum dibayar/.test(await text()), (await text()).slice(-300));
    ok(`${mode}: B4 pelanggan tetap ada`, (await store('db.customers')).some((c) => c.id === 'uji-0' && !c.archivedAt));
    await close();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'SEMUA LOLOS');
process.exit(fails.length ? 1 : 0);
