/**
 * Uji bug hasil audit terarah 07/12/2026 (docs/Audit_Bug_Terarah.md) supaya tidak muncul lagi. Memakai kode penyimpanan HP yang
 * asli (db-hp.mjs), jadi bug yang hanya ada di HP ikut tertangkap. Bug yang letaknya di layar (A3, A4, B1) diuji di
 * pesanan-audit-check.mjs. Jalankan: node --no-warnings tools/uji/audit-check.mjs (Node 22).
 */
import { kv, path, require, sqlite, src, withCategoryAndStock } from './db-hp.mjs';

const load = (rel) => require(path.join(src, rel));
sqlite.exec('PRAGMA foreign_keys = ON');
const produk = withCategoryAndStock(load('db/produk.ts'));
const pelanggan = load('db/pelanggan.ts');
const transaksi = load('db/transaksi.ts');
const baca = load('db/transaksi-baca.ts');
const hutang = load('db/hutang.ts');
const pesanan = load('db/pesanan.ts');
const pesananKeranjang = load('db/pesanan-keranjang.ts');
const keranjang = load('db/keranjang.ts');
const laporan = load('db/laporan-data.ts');
const halaman = load('domain/laporan-halaman.ts');
const belanja = load('db/belanja.ts');
const pengaturan = load('db/pengaturan.ts');

let okCount = 0;
const fails = [];
const ok = (label, cond, detail) => (cond ? okCount++ : fails.push(`${label}${detail === undefined ? '' : ` → ${JSON.stringify(detail)}`}`));
const q1 = (sql, ...p) => sqlite.prepare(sql).get(...p);
const qa = (sql, ...p) => sqlite.prepare(sql).all(...p);

const category = produk.listCategories()[0];
let count = 0;
const addProduct = (price, stock, cost, more = {}) => {
  const r = produk.addProduct({ name: `Produk ${++count}`, categoryId: category.id, unit: 'pcs', price, stock, minStock: 0, cost, barcode: '', ...more });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.product.id;
};
const addCustomer = (name) => pelanggan.addCustomer(name, '').customer;
const cart = (items, extra = {}) => ({ items, updatedAt: new Date().toISOString(), ...extra });
const line = (productId, qty, more = {}) => ({ productId, qty, mode: 'sisa', ...more });
const order = (id, customer, items, amounts) => ({ id, number: `PSN-${id}`, createdAt: new Date().toISOString(), customerId: customer.id, customerName: customer.name, items, lines: amounts.map((amount) => ({ name: 'x', qtyText: 'x', amount })), total: amounts.reduce((s, a) => s + a, 0) });
const cash = () => {
  const from = new Date(2020, 0, 1);
  const to = new Date(2031, 0, 1);
  return halaman.buildReport(laporan.reportSource(from, to), from, to).cash;
};
const raisePrice = (id, price) => {
  const p = produk.getProduct(id);
  const r = produk.updateProduct(id, { name: p.name, categoryId: p.categoryId, unit: 'pcs', price, minStock: 0, barcode: '', packages: [] });
  if (!r.ok) throw new Error(JSON.stringify(r));
};

// A1. Ganti pelanggan pesanan
{
  const a = addProduct(2000, 50, 1500);
  const [budi, siti] = ['Budi', 'Siti'].map(addCustomer);
  pesanan.saveOrder(order('a1', budi, [line(a, 2)], [4000]));
  pesanan.saveOrder(order('a1', siti, [line(a, 2)], [4000]));
  const saved = pesanan.getOrder('a1');
  ok('A1 ID pelanggan pesanan ikut diganti', saved.customerId === siti.id && saved.customerName === 'Siti', saved);
}

// A2. Harga naik / turun sesudah nota dikirim
{
  const naik = addProduct(2000, 50, 1500);
  const tetap = addProduct(3000, 50, 1500);
  const dewi = addCustomer('Dewi');
  pesanan.saveOrder(order('a2', dewi, [line(naik, 10), line(tetap, 1)], [20000, 3000]));
  raisePrice(naik, 2500);
  const saved = pesanan.getOrder('a2');
  const items = pesananKeranjang.orderCartItems(saved);
  ok('A2 hanya barang yang harganya berubah dikunci', items[0].customPrice === 20000 && items[1].customPrice === undefined, items);
  keranjang.saveCart(cart(items, { customerId: dewi.id }));
  const r = transaksi.saveSale({ method: 'TUNAI', received: 100000 }, saved.id);
  ok('A2 ditagih sesuai nota', r.ok && r.total === 23000, r);
  ok('A2 pesanan selesai', !pesanan.listOrders().some((o) => o.id === 'a2'));
}

// A6. Gabung pesanan yang memakai harga sendiri
{
  const a = addProduct(2000, 50, 1500);
  const eka = addCustomer('Eka');
  const merged = pesananKeranjang.orderCartItems(order('a6', eka, [line(a, 2, { customPrice: 3500 })], [3500]), [line(a, 3)]);
  ok('A6 satu produk satu baris, harga = 3.500 + 6.000', merged.length === 1 && merged[0].qty === 5 && merged[0].customPrice === 9500, merged);
  const double = pesananKeranjang.orderCartItems(order('a6b', eka, [line(a, 2, { customPrice: 3500 }), line(a, 3)], [3500, 6000]));
  ok('A6 pesanan lama yang kembar dirapikan', double.length === 1 && double[0].qty === 5 && double[0].customPrice === 9500, double);
}

// A5. Hutang yang sudah dibayar diedit di bawah jumlah bayarnya
{
  const a = addProduct(10000, 100, 7000);
  const eko = addCustomer('Eko');
  pengaturan.saveMdrText('1');
  const before = cash();
  const r = transaksi.recordSale(cart([line(a, 10)], { customerId: eko.id }), { method: 'HUTANG', paidNow: 30000, paidWith: 'TUNAI' }, new Date());
  hutang.payDebts([{ transactionId: r.id, amount: 30000 }], 'QRIS');
  const e = transaksi.updateSale(r.id, cart([line(a, 4)], { customerId: eko.id }), new Date());
  const after = cash();
  ok('A5 edit tersimpan', e.ok && e.total === 40000, e);
  ok('A5 Kas Tunai = DP 30.000', after.accounts.TUNAI.closing - before.accounts.TUNAI.closing === 30000);
  ok('A5 uang masuk QRIS = sisa 10.000', after.accounts.QRIS.in - before.accounts.QRIS.in === 10000);
  const rows = qa('SELECT amount, status, method, mdr_fee, paid_at FROM debt_payments WHERE transaction_id = ? ORDER BY status, amount', r.id);
  const valid = rows.filter((p) => p.status === 'VALID');
  ok('A5 pembayaran sah = total baru, riwayat lama disimpan', valid.reduce((s, p) => s + p.amount, 0) === 40000 && rows.filter((p) => p.status === 'DIBATALKAN').length === 1, rows);
  ok('A5 potongan QRIS dihitung ulang', valid.find((p) => p.method === 'QRIS')?.mdr_fee === 100, rows);
  ok('A5 tetap lunas', baca.getTransaction(r.id).paymentStatus === 'LUNAS' && transaksi.customerDebt(eko.id) === 0);
  transaksi.cancelSale(r.id, null);
  const cancelled = cash();
  ok('A5 dibatalkan → kas kembali seperti semula', cancelled.accounts.TUNAI.closing === before.accounts.TUNAI.closing && cancelled.accounts.QRIS.closing === before.accounts.QRIS.closing);
}

// A7, B5. Backup
{
  const backup = load('domain/backup.ts');
  const malam = load('domain/backup-malam.ts');
  const name = (second) => backup.backupFileName(new Date(2026, 11, 7, 10, 5, second), 'pengaman');
  ok('A7 pengaman menit yang sama beda nama', name(2) !== name(50));
  const future = new Date(2028, 0, 1, 21);
  ok('B5 backup otomatis tetap dibuat', backup.autoBackupDue(true, future, new Date(2026, 11, 8, 21, 30), 'tinggal'));
  ok('B5 backup terlewat tetap diberitahukan', malam.missedLastNight(true, new Date(2026, 10, 1), future, new Date(2026, 11, 8, 9)));
}

// B2. Transaksi dibatalkan / diedit sesudah produknya dihapus
{
  const extraCategory = produk.addCategory('Kategori Sementara').category;
  const a = addProduct(10000, 5, 7000, { barcode: '8991234567890', categoryId: extraCategory.id });
  const nameBefore = produk.getProduct(a).name;
  const value = produk.stockValueList().total;
  const r = transaksi.recordSale(cart([line(a, 5)]), { method: 'TUNAI', received: 50000 }, new Date());
  ok('B2 produk habis bisa dihapus', produk.archiveProduct(a).ok);
  ok('B2 kategorinya bisa dihapus', produk.archiveCategory(extraCategory.id).ok);
  // Nama dan barcode yang sama dipakai produk baru
  const twin = produk.addProduct({ name: nameBefore, categoryId: category.id, unit: 'pcs', price: 1000, stock: 0, minStock: 0, cost: 0, barcode: '8991234567890' });
  ok('B2 nama produk terhapus boleh dipakai lagi', twin.ok, twin);
  const c = transaksi.cancelSale(r.id, null);
  const back = produk.getProduct(a);
  ok('B2 produk muncul lagi dan namanya dilaporkan', c?.revived.join() === `${nameBefore} (2)` && back?.stock === 5 && back?.name === `${nameBefore} (2)`, { c, back });
  ok('B2 barcode milik produk baru tidak bentrok', !back?.barcode, back);
  ok('B2 nilai stok Laporan utuh', produk.stockValueList().total === value);
  ok('B2 kategorinya aktif lagi', produk.listCategories().some((x) => x.id === extraCategory.id));
  ok('B2 batal kedua kali = null', transaksi.cancelSale(r.id, null) === null);
  const normal = addProduct(1000, 5, 500);
  const r2 = transaksi.recordSale(cart([line(normal, 1)]), { method: 'TUNAI', received: 1000 }, new Date());
  ok('B2 produk yang masih ada tidak dilaporkan', transaksi.cancelSale(r2.id, null)?.revived.length === 0);

  // Lewat Edit: barang yang produknya sudah dihapus dikeluarkan dari transaksi
  const gone = addProduct(10000, 2, 7000);
  const r3 = transaksi.recordSale(cart([line(gone, 2), line(normal, 1)]), { method: 'TUNAI', received: 50000 }, new Date());
  produk.archiveProduct(gone);
  const e = transaksi.updateSale(r3.id, cart([line(normal, 1)]), new Date());
  ok('B2 Edit: produk muncul lagi', e.ok && e.revived.length === 1 && produk.getProduct(gone)?.stock === 2, e);
}

// B3. Hutang tidak hidup lagi atas nama pelanggan yang sudah dihapus
{
  const a = addProduct(10000, 50, 7000);
  const fajar = addCustomer('Fajar');
  const r = transaksi.recordSale(cart([line(a, 2)], { customerId: fajar.id }), { method: 'HUTANG', paidNow: 0, paidWith: 'TUNAI' }, new Date());
  hutang.payDebts([{ transactionId: r.id, amount: 20000 }], 'TUNAI');
  ok('B3 pelanggan lunas bisa dihapus', pelanggan.archiveCustomer(fajar.id).ok);
  const naik = transaksi.updateSale(r.id, cart([line(a, 3)], { customerId: fajar.id }), new Date());
  ok('B3 hutang bertambah ditolak', !naik.ok && naik.reason === 'customer-gone', naik);
  ok('B3 stok tidak berubah saat ditolak', produk.getProduct(a).stock === 48);
  const turun = transaksi.updateSale(r.id, cart([line(a, 1)], { customerId: fajar.id }), new Date());
  ok('B3 yang tetap lunas boleh disimpan', turun.ok, turun);
  const gina = addCustomer('Gina');
  ok('B3 pelanggan lain dipilih → boleh', transaksi.updateSale(r.id, cart([line(a, 3)], { customerId: gina.id }), new Date()).ok);
}

// Audit menyeluruh: hutang BARU atas pelanggan yang sudah dihapus juga ditolak di lapisan data
{
  const a = addProduct(5000, 10, 4000);
  const rudi = addCustomer('Rudi');
  pelanggan.archiveCustomer(rudi.id);
  const r = transaksi.recordSale(cart([line(a, 1)], { customerId: rudi.id }), { method: 'HUTANG', paidNow: 0, paidWith: 'TUNAI' }, new Date());
  ok('hutang baru atas pelanggan terhapus ditolak', !r.ok && r.reason === 'payment', r);
  ok('tunai atas pelanggan terhapus tetap boleh', transaksi.recordSale(cart([line(a, 1)], { customerId: rudi.id }), { method: 'TUNAI', received: 5000 }, new Date()).ok);
}

// B4. Pelanggan yang masih punya pesanan
{
  const a = addProduct(2000, 50, 1500);
  const hadi = addCustomer('Hadi');
  pesanan.saveOrder(order('b4', hadi, [line(a, 1)], [2000]));
  const r = pelanggan.archiveCustomer(hadi.id);
  ok('B4 ditolak', !r.ok && r.hasOrder === true, r);
  pesanan.cancelOrder('b4');
  ok('B4 sesudah pesanannya batal → boleh', pelanggan.archiveCustomer(hadi.id).ok);
}

// B5. Transaksi bertanggal masa depan yang sudah dibatalkan tidak memicu peringatan jam lagi
{
  const a = addProduct(2000, 50, 1500);
  const r = transaksi.recordSale(cart([line(a, 1)]), { method: 'TUNAI', received: 2000 }, new Date(2028, 0, 1));
  transaksi.cancelSale(r.id, 'Salah catat');
  ok('B5 peringatan jam berhenti', transaksi.lastTransactionAt().getFullYear() < 2028);
}

// C1. Keranjang gagal dikosongkan sesudah transaksi tersimpan
{
  const a = addProduct(5000, 10, 4000);
  keranjang.saveCart(cart([line(a, 2)]));
  const original = { delete: kv.delete.bind(kv), set: kv.set.bind(kv) };
  kv.delete = kv.set = () => {
    throw new Error('memori penuh');
  };
  let result = null;
  try {
    result = transaksi.saveSale({ method: 'TUNAI', received: 10000 });
  } catch {
    // result tetap null = gagal
  }
  Object.assign(kv, original);
  ok('C1 transaksi tetap dilaporkan tersimpan', result?.ok === true && q1("SELECT COUNT(*) n FROM transaction_items WHERE product_id = ?", a).n === 1, result);
}

// C2. Batalkan Belanja mempertahankan Perkiraan Harga Beli
{
  const a = addProduct(2000, 0, 0);
  belanja.addToPlan([{ productId: a, target: 10, estimatedPrice: 1500 }]);
  const plan = belanja.listPlan().find((x) => x.productId === a);
  const session = belanja.startShopping({ planIds: [plan.id], place: null });
  belanja.cancelShopping(session.sessionId);
  ok('C2 Perkiraan Harga Beli tetap', belanja.listPlan().find((x) => x.productId === a)?.estimatedPrice === 1500);
}

ok('rujukan antartabel sah', qa('PRAGMA foreign_key_check').length === 0);
for (const f of fails) console.log('GAGAL', f);
console.log(fails.length ? `${fails.length} dari ${okCount + fails.length} pemeriksaan audit gagal` : `SEMUA LOLOS · ${okCount} pemeriksaan bug audit`);
process.exit(fails.length ? 1 : 0);
