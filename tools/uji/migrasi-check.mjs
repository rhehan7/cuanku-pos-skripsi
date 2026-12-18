/**
 * Uji migrasi database HP + simpan transaksi (T-09) dengan SQLite Node (node:sqlite), tanpa HP/Expo Go.
 * Kode aplikasi asli (`app/src/db/*.ts`, `app/src/domain/*.ts`) dimuat langsung: TypeScript diterjemahkan dengan
 * `typescript` milik app, modul Expo diganti tiruan kecil (SQLite → node:sqlite, kv-store → Map, crypto → node:crypto).
 *
 * Alur: database versi 5 (sebelum migrasi transaksi) diisi data lewat fungsi aplikasi → migrasi 6 dijalankan → data lama
 * utuh, rujukan antartabel sah → simpan transaksi Tunai/Hutang lewat `saveSale` → stok, nomor, hutang, pengaman.
 * Jalankan: node tools/uji/migrasi-check.mjs (Node 22). Hanya menampilkan ringkasan + yang GAGAL.
 */
import { randomUUID } from 'node:crypto';
import { fresh, kv, path, require, sqlite, src, withCategoryAndStock } from './db-hp.mjs';

// --- Uji ---------------------------------------------------------------------------------------------------------
let okCount = 0;
const fails = [];
const ok = (label, cond) => (cond ? okCount++ : fails.push(label));
const q1 = (sql, ...p) => sqlite.prepare(sql).get(...p);
const qa = (sql, ...p) => sqlite.prepare(sql).all(...p);
sqlite.exec('PRAGMA foreign_keys = ON');

// 1. Database versi 5 berisi data (seperti HP pemilik sekarang)
globalThis.__MIG_LIMIT = 5;
const produk = withCategoryAndStock(fresh('db/produk.ts'));
const cat = produk.listCategories()[0];
const kopi = produk.addProduct({ name: 'Kopi Uji', categoryId: cat.id, unit: 'pcs', price: 2000, stock: 25, minStock: 5, cost: 1750, barcode: '' });
const telur = produk.addProduct({ name: 'Telur Uji', categoryId: cat.id, unit: 'kg', price: 30500, stock: 4500, minStock: 0, cost: 26500, barcode: '' });
const budi = fresh('db/pelanggan.ts').addCustomer('Budi Uji', '081234567890');
ok('data versi 5 dibuat', kopi.ok && telur.ok && budi.ok && q1('PRAGMA user_version').user_version === 5);
const before = {
  products: q1('SELECT COUNT(*) n FROM products').n,
  adjustments: q1('SELECT COUNT(*) n FROM stock_adjustments').n,
  customers: q1('SELECT COUNT(*) n FROM customers').n,
  categories: q1('SELECT COUNT(*) n FROM categories').n,
  kopiStock: q1('SELECT stock_qty s, inventory_value v FROM products WHERE id = ?', kopi.product.id),
};

// 2. Migrasi 6 pada database yang sudah berisi data
// 2a. Sampai versi 11 dulu, lalu isi Rencana Belanja seperti HP yang sudah memakai Rencana sebelum migrasi 12 (Log Q-225)
globalThis.__MIG_LIMIT = 11;
sqlite.exec('PRAGMA foreign_keys = OFF');
fresh('db/database.ts').getDb();
sqlite.prepare("INSERT INTO shopping_plan_items (id, product_id, target_qty, created_at, updated_at, device_id) VALUES ('rencana-lama', ?, 7, 'a', 'a', 'd')").run(kopi.product.id);
// Kegiatan belanja lama (sebelum migrasi 13, tempat belanja Log Q-230)
sqlite.prepare("INSERT INTO shopping_sessions (id, status, started_at, finished_at, created_at, updated_at, device_id) VALUES ('sesi-lama', 'SELESAI', '2000-01-01T00:00:00.000Z', '2000-01-01T01:00:00.000Z', 'a', 'a', 'd')").run();
ok('versi 11 + Rencana lama dibuat', q1('PRAGMA user_version').user_version === 11 && q1('SELECT COUNT(*) n FROM shopping_plan_items').n === 1);
// 2b. Sampai versi 16, lalu isi belanja yang sedang berjalan dari Rencana ber-perkiraan (sebelum migrasi 17, Log Q-324):
// Telur (berat, tanpa Harga Beli Terakhir) sedang dibeli; Gula di belanja yang sudah selesai; Susu sedang dibeli tetapi
// Total Biayanya sudah diisi sendiri. Item Rencana diarsip pada detik yang sama dengan dibuatnya item belanja.
globalThis.__MIG_LIMIT = 16;
sqlite.exec('PRAGMA foreign_keys = OFF');
fresh('db/database.ts').getDb();
const T = '2026-11-19T08:00:00.000Z';
const planRow = sqlite.prepare("INSERT INTO shopping_plan_items (id, product_id, target_qty, estimated_price, archived_at, created_at, updated_at, device_id) VALUES (?, ?, 1500, ?, ?, 'a', 'a', 'd')");
const itemRow = sqlite.prepare(
  "INSERT INTO shopping_items (id, session_id, product_id, position, target_qty, obtained_qty, total_cost, cost_is_manual, last_price_snapshot, created_at, updated_at, device_id) VALUES (?, ?, ?, 0, 1500, 1500, ?, ?, NULL, ?, ?, 'd')",
);
sqlite.prepare("INSERT INTO shopping_sessions (id, status, started_at, created_at, updated_at, device_id) VALUES ('sesi-17', 'SEDANG', ?, ?, ?, 'd')").run(T, T, T);
sqlite.prepare("INSERT INTO shopping_sessions (id, status, started_at, finished_at, created_at, updated_at, device_id) VALUES ('sesi-17-selesai', 'SELESAI', ?, ?, ?, ?, 'd')").run(T, T, T, T);
planRow.run('rencana-17-telur', telur.product.id, 14000, T);
itemRow.run('item-17-telur', 'sesi-17', telur.product.id, null, 0, T, T);
planRow.run('rencana-17-gula', telur.product.id, 14000, '2026-11-19T08:00:01.000Z');
itemRow.run('item-17-selesai', 'sesi-17-selesai', telur.product.id, null, 0, '2026-11-19T08:00:01.000Z', '2026-11-19T08:00:01.000Z');
planRow.run('rencana-17-manual', kopi.product.id, 3000, '2026-11-19T08:00:02.000Z');
itemRow.run('item-17-manual', 'sesi-17', kopi.product.id, 5000, 1, '2026-11-19T08:00:02.000Z', '2026-11-19T08:00:02.000Z');
ok('versi 16 + belanja dari Rencana ber-perkiraan dibuat', q1('PRAGMA user_version').user_version === 16);
globalThis.__MIG_LIMIT = undefined;
sqlite.exec('PRAGMA foreign_keys = OFF');
const database = fresh('db/database.ts');
database.getDb();
// Migrasi 17 (Log Q-324): perkiraan ikut ke item belanja; Total Biaya awal hanya untuk yang SEDANG dan belum diisi sendiri
const item17 = (id) => q1('SELECT estimated_price e, total_cost c FROM shopping_items WHERE id = ?', id);
ok('migrasi 17: belanja berjalan tanpa Total Biaya → perkiraan dibawa + Total Biaya = 1,5 kg × Rp14.000', JSON.stringify(item17('item-17-telur')) === JSON.stringify({ e: 14000, c: 21000 }));
ok('migrasi 17: belanja yang sudah selesai → Total Biaya tidak diubah', item17('item-17-selesai')?.c === null);
ok('migrasi 17: Total Biaya yang diisi sendiri tidak ditimpa', item17('item-17-manual')?.c === 5000);
let badItemEstimate = false;
try {
  sqlite.prepare("UPDATE shopping_items SET estimated_price = 0 WHERE id = 'item-17-telur'").run();
} catch {
  badItemEstimate = true;
}
ok('migrasi 17: database menolak perkiraan 0 di item belanja', badItemEstimate);
// Data uji migrasi 17 dibuang lagi supaya langkah berikutnya memakai keadaan yang sama seperti sebelumnya
sqlite.exec("DELETE FROM shopping_items WHERE id LIKE 'item-17-%'; DELETE FROM shopping_sessions WHERE id LIKE 'sesi-17%'; DELETE FROM shopping_plan_items WHERE id LIKE 'rencana-17-%';");
const rencanaLama = fresh('db/belanja.ts').listPlan().find((r) => r.id === 'rencana-lama');
ok('migrasi 12: Rencana lama utuh, Perkiraan Harga Beli kosong', rencanaLama?.target === 7 && rencanaLama.estimatedPrice === null);
let badEstimate = false;
try {
  sqlite.prepare("UPDATE shopping_plan_items SET estimated_price = 0 WHERE id = 'rencana-lama'").run();
} catch {
  badEstimate = true;
}
ok('migrasi 12: database menolak Perkiraan Harga Beli 0', badEstimate);
const sesiLama = fresh('db/belanja.ts').historySessions().find((s) => s.id === 'sesi-lama');
ok('migrasi 13: kegiatan belanja lama utuh, Tempat belanja kosong', sesiLama?.status === 'SELESAI' && sesiLama.place === null);
let badPlace = false;
try {
  sqlite.prepare("UPDATE shopping_sessions SET place = ? WHERE id = 'sesi-lama'").run('x'.repeat(41));
} catch {
  badPlace = true;
}
ok('migrasi 13: database menolak Tempat belanja lebih dari 40 huruf', badPlace);
sqlite.prepare("UPDATE shopping_plan_items SET archived_at = 'a' WHERE id = 'rencana-lama'").run();
// 18 (Log Q-439): indeks data banyak ikut terbuat di database lama yang dimigrasi
ok('migrasi sampai versi terbaru (19), indeks data banyak + ringkasan Uang Masuk ada', q1('PRAGMA user_version').user_version === 19 && !!q1("SELECT 1 x FROM sqlite_master WHERE name = 'cash_in_hourly'") && ['transactions_open_debt', 'transactions_paid_off', 'transactions_cash', 'debt_payments_paid'].every((name) => !!q1('SELECT 1 x FROM sqlite_master WHERE name = ?', name)) && !!q1("SELECT 1 x FROM sqlite_master WHERE name = 'orders'") && !q1("SELECT 1 x FROM sqlite_master WHERE name = 'shopping_sessions_one_active'") && !!q1("SELECT 1 x FROM sqlite_master WHERE name = 'purchase_cancellations'") && !!q1("SELECT 1 x FROM sqlite_master WHERE name = 'transaction_edits'") && !!q1("SELECT 1 x FROM sqlite_master WHERE name = 'cash_entries'"));
ok('data lama utuh (produk, riwayat stok, pelanggan, kategori)', ['products', 'stock_adjustments', 'customers', 'categories'].every((t, i) => q1(`SELECT COUNT(*) n FROM ${t}`).n === [before.products, before.adjustments, before.customers, before.categories][i]));
ok('stok & nilai produk lama tidak berubah', JSON.stringify(q1('SELECT stock_qty s, inventory_value v FROM products WHERE id = ?', kopi.product.id)) === JSON.stringify(before.kopiStock));
ok('rujukan antartabel sah', qa('PRAGMA foreign_key_check').length === 0);
// Migrasi 16 (Log Q-319): data lama tetap tercatat dari Kas Tunai
ok('migrasi 16: Barang Masuk & belanja lama = Kas Tunai', q1("SELECT COUNT(*) n FROM stock_adjustments WHERE cash_account <> 'TUNAI'").n === 0 && q1("SELECT COUNT(*) n FROM shopping_sessions WHERE paid_from <> 'TUNAI'").n === 0);
ok('tabel transaksi kosong & indeks nomor unik ada', q1('SELECT COUNT(*) n FROM transactions').n === 0 && !!q1("SELECT 1 x FROM sqlite_master WHERE name = 'transactions_number'"));

// 3. Simpan transaksi lewat kode aplikasi
const transaksi = fresh('db/transaksi.ts');
const keranjang = fresh('db/keranjang.ts');
const pelanggan = fresh('db/pelanggan.ts');
const produk6 = withCategoryAndStock(fresh('db/produk.ts'));
const cartOf = (items, extra = {}) => keranjang.saveCart({ items, updatedAt: new Date().toISOString(), ...extra });
// Tunai: Kopi 13 pcs + Telur 600 g
cartOf([
  { productId: kopi.product.id, qty: 13, mode: 'sisa' },
  { productId: telur.product.id, qty: 600, mode: 'sisa' },
]);
const total1 = transaksi.saveSale({ method: 'TUNAI', received: 100000 });
ok(`Tunai tersimpan, nomor ...-0001 (${total1.number})`, total1.ok && /^TRX-\d{6}-0001$/.test(total1.number));
ok('Tunai: kembalian = uang − total, lunas', total1.ok && total1.change === 100000 - total1.total && q1('SELECT payment_status s FROM transactions WHERE id = ?', total1.id).s === 'LUNAS');
ok('2 item tersimpan berurutan, HPP terkunci', qa('SELECT position, hpp FROM transaction_items WHERE transaction_id = ? ORDER BY position', total1.id).length === 2);
ok('stok Kopi berkurang 13', q1('SELECT stock_qty s FROM products WHERE id = ?', kopi.product.id).s === 12);
const tx1 = q1('SELECT total_hpp h, profit p, total t FROM transactions WHERE id = ?', total1.id);
ok('keuntungan = total − HPP; nilai persediaan berkurang tepat HPP', tx1.p === tx1.t - tx1.h && before.kopiStock.v + 119_250_000 - (q1('SELECT SUM(inventory_value) v FROM products').v) === tx1.h * 1000);
ok('keranjang dikosongkan', keranjang.loadCart().items.length === 0);

// Hutang tanpa pelanggan → ditolak, tidak ada yang tertulis
cartOf([{ productId: kopi.product.id, qty: 2, mode: 'sisa' }]);
const noName = transaksi.saveSale({ method: 'HUTANG', paidNow: 0, paidWith: 'TUNAI' });
ok('Hutang tanpa pelanggan ditolak', !noName.ok && noName.reason === 'payment' && q1('SELECT COUNT(*) n FROM transactions').n === 1);

// Hutang dengan uang muka
cartOf([{ productId: kopi.product.id, qty: 2, mode: 'sisa' }], { customerId: budi.customer.id });
const debt = transaksi.saveSale({ method: 'HUTANG', paidNow: 1000, paidWith: 'TUNAI' });
ok(`Hutang tersimpan, nomor ...-0002 (${debt.number})`, debt.ok && debt.number.endsWith('-0002') && debt.remaining === debt.total - 1000);
ok('uang muka = baris DP, belum lunas', q1("SELECT COUNT(*) n FROM debt_payments WHERE transaction_id = ? AND kind = 'DP' AND amount = 1000", debt.id).n === 1 && q1('SELECT payment_status s FROM transactions WHERE id = ?', debt.id).s === 'BELUM_LUNAS');
ok('Hutang sebelumnya pelanggan = sisa hutang', transaksi.customerDebt(budi.customer.id) === debt.remaining);
ok('pelanggan berhutang tidak bisa dihapus', pelanggan.archiveCustomer(budi.customer.id).owes === true);
ok('waktu transaksi terakhir terbaca', transaksi.lastTransactionAt() instanceof Date);

// Stok kurang → ditolak, tidak ada yang tertulis
cartOf([{ productId: kopi.product.id, qty: 99, mode: 'sisa' }]);
const short = transaksi.saveSale({ method: 'TUNAI', received: 500000 });
ok('stok kurang ditolak dengan nama produk', !short.ok && short.reason === 'stock' && short.productName === 'Kopi Uji' && q1('SELECT COUNT(*) n FROM transactions').n === 2);

// Nomor tidak bisa kembar (indeks unik)
let dup = false;
try {
  sqlite.prepare("INSERT INTO transactions (id, number, payment_method, rounding_mode, rounding_direction, subtotal, total, total_hpp, profit, payment_status, created_at, updated_at, device_id) VALUES (?, ?, 'TUNAI', 'ITEM', 'ATAS', 0, 0, 0, 0, 'LUNAS', '', '', '')").run(randomUUID(), total1.number);
} catch {
  dup = true;
}
ok('nomor transaksi kembar ditolak database', dup);
ok('rujukan antartabel tetap sah', qa('PRAGMA foreign_key_check').length === 0);

// Bayar Hutang (§2.12, db/hutang.ts): cicilan menempel pada transaksi asal; melebihi sisa ditolak; sisa 0 → Lunas
const hutang = fresh('db/hutang.ts');
const listed = hutang.listDebts();
ok('daftar hutang: Budi dengan sisa hutangnya', listed.length === 1 && listed[0].customerId === budi.customer.id && listed[0].remaining === debt.remaining);
ok('bayar melebihi sisa / 0 ditolak', hutang.payDebt(debt.id, debt.remaining + 1, 'TUNAI').ok === false && hutang.payDebt(debt.id, 0, 'TUNAI').ok === false);
const part = hutang.payDebt(debt.id, 1000, 'TUNAI');
ok('bayar sebagian → sisa berkurang, belum lunas', part.ok && part.remaining === debt.remaining - 1000 && !part.paidOff && q1('SELECT payment_status s FROM transactions WHERE id = ?', debt.id).s === 'BELUM_LUNAS');
const full = hutang.payDebt(debt.id, debt.remaining - 1000, 'TUNAI');
ok('bayar sisa → Lunas, keluar dari daftar hutang', full.ok && full.paidOff && q1('SELECT payment_status s, paid_off_at p FROM transactions WHERE id = ?', debt.id).p !== null && hutang.listDebts().length === 0);
ok('transaksi lunas tidak bisa dibayar lagi', hutang.payDebt(debt.id, 1000, 'TUNAI').missing === true);
ok('setelah lunas: pelanggan bisa dihapus, penjualan tidak bertambah', transaksi.customerDebt(budi.customer.id) === 0 && q1('SELECT COUNT(*) n FROM transactions').n === 2 && q1("SELECT COUNT(*) n FROM debt_payments WHERE kind = 'CICILAN'").n === 2);

// Baca ulang transaksi tersimpan (Layar Nota, Riwayat, Detail)
const baca = fresh('db/transaksi-baca.ts');
const saved = baca.getTransaction(debt.id);
ok('baca transaksi: item, pelanggan, DP + cicilan urut', saved && saved.customer?.name === 'Budi Uji' && saved.items.length === 1 && saved.items[0].productName === 'Kopi Uji' && saved.payments.map((p) => p.kind).join() === 'DP,CICILAN,CICILAN' && saved.paymentStatus === 'LUNAS');
const t1 = baca.getTransaction(total1.id);
ok('baca transaksi Tunai: uang diterima, kembalian, item berat dalam gram', t1.cashReceived === 100000 && t1.changeAmount === total1.change && t1.items[1].unit === 'kg' && t1.items[1].qty === 600 && t1.customer === null);
const hist = baca.listTransactions();
ok('riwayat: terbaru di atas', hist.length === 2 && hist[0].number === debt.number && hist[0].customerName === 'Budi Uji' && hist[1].customerName === null);
ok('transaksi tidak ada → null', baca.getTransaction('tidak-ada') === null);

// Riwayat Transaksi (T-12): cari + filter + ringkasan, batal transaksi (stok kembali), transaksi contoh pratinjau
const now = new Date();
const today = { period: 'hari-ini', query: '' };
ok('riwayat hari ini: 2 transaksi, terbaru di atas', baca.searchTransactions(today, now, 50).map((r) => r.number).join() === [debt.number, total1.number].join());
ok('cari nama (huruf kecil) / nomor; % tidak dianggap wildcard', baca.searchTransactions({ ...today, query: 'budi' }, now, 50).length === 1 && baca.searchTransactions({ ...today, query: total1.number.slice(-4) }, now, 50).length === 1 && baca.searchTransactions({ ...today, query: '%' }, now, 50).length === 0);
const searchCount = (q) => baca.searchTransactions({ ...today, query: q }, now, 50).length;
ok('cari nomor: huruf kecil, tanpa "-", dengan spasi tetap cocok; nama huruf kecil cocok', searchCount('trx') === 2 && searchCount(total1.number.replace(/-/g, '').toLowerCase()) === 1 && searchCount(total1.number.replace(/-/g, ' ')) === 1 && searchCount('BUDI') === 1 && searchCount('--') === 0);
ok('filter cara bayar Hutang', baca.searchTransactions({ ...today, method: 'HUTANG' }, now, 50).length === 1);
const kopiBeforeCancel = q1('SELECT stock_qty s, inventory_value v FROM products WHERE id = ?', kopi.product.id);
const kopiHpp = q1('SELECT hpp h FROM transaction_items WHERE transaction_id = ? AND product_id = ?', total1.id, kopi.product.id).h;
ok('batal transaksi: status, stok kembali, nilai kembali tepat sebesar HPP', transaksi.cancelSale(total1.id, 'uji') && q1('SELECT status s FROM transactions WHERE id = ?', total1.id).s === 'DIBATALKAN' && q1('SELECT stock_qty s FROM products WHERE id = ?', kopi.product.id).s === kopiBeforeCancel.s + 13 && q1('SELECT inventory_value v FROM products WHERE id = ?', kopi.product.id).v === kopiBeforeCancel.v + kopiHpp * 1000);
ok('batal dua kali ditolak', transaksi.cancelSale(total1.id, 'uji') === null);
const sum = baca.historySummary(today, now);
ok('ringkasan: yang sah + totalnya, dibatalkan terpisah', sum.valid === 1 && sum.cancelled === 1 && sum.total === debt.total);
ok('filter Dibatalkan', baca.searchTransactions({ ...today, status: 'DIBATALKAN' }, now, 50).map((r) => r.id).join() === total1.id);
const seeded = fresh('preview/contoh-transaksi.ts').seedExampleSales(now);
ok(`transaksi contoh tersimpan (${seeded}) + 1 dibatalkan, rujukan sah`, seeded >= 8 && q1("SELECT COUNT(*) n FROM transactions WHERE cancel_reason = 'Contoh: salah input'").n === 1 && qa('PRAGMA foreign_key_check').length === 0 && q1('SELECT MIN(stock_qty) m FROM products').m >= 0);
ok('7 hari memuat lebih banyak dari hari ini', baca.searchTransactions({ period: '7-hari', query: '' }, now, 500).length > baca.searchTransactions(today, now, 500).length);
// Riwayat dibaca bertahap (Log Q-439): halaman berikutnya dimulai sesudah baris terakhir (keyset), hasil sambungannya sama
// persis dengan membaca sekaligus, tanpa baris ganda/terlewat, juga saat beberapa transaksi berjam sama
{
  const week = { period: '7-hari', query: '' };
  const all = baca.searchTransactions(week, now, 500).map((r) => r.id);
  const paged = [];
  for (let page = baca.searchTransactions(week, now, 3); page.length; page = baca.searchTransactions(week, now, 3, page[page.length - 1])) paged.push(...page.map((r) => r.id));
  ok(`riwayat bertahap 3 baris = sekaligus (${all.length} baris)`, all.length > 3 && paged.join() === all.join());
}

// Bayar per pelanggan (T-17 usulan, Q-160): bagi dari transaksi paling lama, simpan sekaligus; gagal satu → tidak ada yang tersimpan
const hutang2 = fresh('db/hutang.ts');
const domHutang = fresh('domain/hutang.ts');
const debts2 = hutang2.listDebts();
const target = debts2.find((d) => d.open.length >= 1);
const payCount = () => q1('SELECT COUNT(*) n FROM debt_payments').n;
const n0 = payCount();
const bad = hutang2.payDebts([{ transactionId: target.open[0].transaction.id, amount: 1000 }, { transactionId: target.open[0].transaction.id, amount: 10_000_000 }], 'TUNAI');
ok('bayar sekaligus: satu bagian tidak sah → tidak ada yang tersimpan (rollback)', bad.ok === false && payCount() === n0);
const parts = domHutang.allocatePayment(target, target.remaining);
const good = hutang2.payDebts(parts.map((p) => ({ transactionId: p.transactionId, amount: p.amount })), 'TUNAI');
ok('bayar sebesar total sisa pelanggan → semua transaksinya lunas, bagian untuk bukti', good.ok && good.parts.length === parts.length && good.parts.every((p) => p.number.startsWith('TRX-')) && !hutang2.listDebts().some((d) => d.customerId === target.customerId));

// Data Laporan (Fitur 3): Uang Masuk per akun + Piutang dari data tersimpan = jumlah langsung dari tabel
const lap = fresh('db/laporan-data.ts');
const ak = fresh('domain/arus-kas.ts');
const endNow = new Date(Date.now() + 60_000);
// Periode sejak awal. Log Q-439: Uang Masuk periode dijumlahkan dari ringkasan per jam (periodIn), bukan dari baris transaksi
const cd = lap.cashData(new Date(0), endNow);
const cIn = cd.periodIn;
const sqlCash = q1("SELECT COALESCE(SUM(total),0) s FROM transactions WHERE status = 'VALID' AND payment_method <> 'HUTANG'").s
  + q1("SELECT COALESCE(SUM(p.amount),0) s FROM debt_payments p JOIN transactions t ON t.id = p.transaction_id WHERE p.status = 'VALID' AND t.status = 'VALID'").s;
ok('Laporan: Uang Masuk (Penjualan + Pembayaran hutang) = jumlah dari tabel', cIn.sales.TUNAI + cIn.sales.QRIS + cIn.debtPayments.TUNAI + cIn.debtPayments.QRIS === sqlCash);
ok('Laporan: Piutang = jumlah sisa hutang daftar Hutang Pelanggan', ak.receivableAt(cd.transactions, cd.payments, endNow) === hutang2.listDebts().reduce((s, d) => s + d.remaining, 0));
// Log Q-439: Uang Masuk sebelum titik tengah (openingIn) + sesudahnya (periodIn) = Uang Masuk sejak awal, per akun & jenis.
// Titik tengah di tengah jam: potongan jam di tepi rentang dihitung dari tabel asal, sisanya dari ringkasan per jam
const midNow = new Date(Date.now() - 30_000);
const cdMid = lap.cashData(midNow, endNow);
const plus = (a, b) => ({ sales: { TUNAI: a.sales.TUNAI + b.sales.TUNAI, QRIS: a.sales.QRIS + b.sales.QRIS }, downPayments: { TUNAI: a.downPayments.TUNAI + b.downPayments.TUNAI, QRIS: a.downPayments.QRIS + b.downPayments.QRIS }, debtPayments: { TUNAI: a.debtPayments.TUNAI + b.debtPayments.TUNAI, QRIS: a.debtPayments.QRIS + b.debtPayments.QRIS }, mdr: a.mdr + b.mdr });
ok('Laporan: Saldo Awal (ringkasan) + Uang Masuk periode = Uang Masuk sejak awal, juga bila batasnya di tengah jam (Log Q-439)', JSON.stringify(plus(cdMid.openingIn, cdMid.periodIn)) === JSON.stringify(cd.periodIn) && midNow.getUTCMinutes() + midNow.getUTCSeconds() > 0);
ok('Laporan: Piutang dari baris terpilih = dari seluruh riwayat (Log Q-439)', ak.receivableAt(cdMid.transactions, cdMid.payments, endNow) === ak.receivableAt(cd.transactions, cd.payments, endNow));
// Uang Keluar → Pembelian Barang (Log Q-175): Barang Masuk lewat kode aplikasi, dibaca Laporan = jumlah langsung dari tabel
const bm = produk6.adjustStock(kopi.product.id, { direction: 'tambah', qty: 10, reason: 'BARANG_MASUK', totalCost: 18000, note: '' });
const ak2 = fresh('domain/arus-kas-keluar.ts');
const endLater = new Date(Date.now() + 60_000);
const bought = lap.purchaseData(endLater);
const sqlBought = q1("SELECT COALESCE(SUM(total_cost),0) s FROM stock_adjustments WHERE reason = 'BARANG_MASUK' AND status = 'VALID'").s;
ok('Laporan: Pembelian Barang = Σ Total Biaya Barang Masuk dari tabel; stok awal tidak dihitung', bm.ok && ak2.purchaseOut(bought, new Date(0), endLater) === sqlBought && sqlBought >= 18000 && bought.every((r) => r.reason === 'BARANG_MASUK'));
// Rincian Pembelian membaca baris yang sama (purchaseData) per Barang Masuk; `purchaseGroups` dihapus di bf5193c karena
// layar tidak memakainya lagi (temuan uji menyeluruh B.2, 27/11/2026)
ok('Laporan: Rincian Pembelian hari ini memuat Kopi Uji (Input Manual)', bought.some((r) => r.source === 'MANUAL' && r.status === 'VALID' && r.productName === 'Kopi Uji' && (r.totalCost ?? 0) >= 18000 && r.cashOutAt >= new Date(Date.now() - 86_400_000)));
// Laporan Penjualan & Laba Rugi (Log Q-170, Q-176): dibaca dari tabel = jumlah langsung dengan SQL
const rusak = produk6.adjustStock(kopi.product.id, { direction: 'kurang', qty: 1, reason: 'BARANG_RUSAK', totalCost: 0, note: '' });
const lapDom = fresh('domain/laporan.ts');
const lr = fresh('domain/laba-rugi.ts');
// Log Q-439: penjualan dijumlahkan database (per tanggal & produk), ringkasannya dari hasil jumlah itu
const sum2 = lapDom.totalsSummary(lap.salesData(new Date(0), endLater));
const sqlSales = q1("SELECT COALESCE(SUM(total),0) s, COUNT(*) n FROM transactions WHERE status = 'VALID'");
const sqlHpp = q1("SELECT COALESCE(SUM(i.hpp),0) h FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id WHERE t.status = 'VALID'").h;
ok('Laporan Penjualan: Total Penjualan, jumlah transaksi, HPP = SQL (yang dibatalkan tidak dihitung)', sum2.sales === sqlSales.s && sum2.count === sqlSales.n && sum2.hpp === sqlHpp && sum2.grossProfit === sqlSales.s - sqlHpp);
const adj = lap.adjustmentData(new Date(0), endLater);
const sqlAdj = qa("SELECT value_before b, value_after a FROM stock_adjustments WHERE status = 'VALID' AND reason NOT IN ('STOK_AWAL', 'BARANG_MASUK')").reduce((t, r) => t + Math.floor((r.b + 500) / 1000) - Math.floor((r.a + 500) / 1000), 0);
ok('Laba Rugi: Penyesuaian Persediaan (Barang Rusak) = selisih nilai dari tabel, mengurangi laba', rusak.ok && lr.inventoryAdjustment(adj) === sqlAdj && sqlAdj > 0 && lr.profitLoss({ sales: sum2.sales, hpp: sum2.hpp, operatingExpense: 0, adjustments: adj }).netProfit === sum2.grossProfit - sqlAdj);

// Edit Transaksi (T-14, Log Q-174): unit lama HPP asli, tambahan Harga Modal sekarang, dihapus kembali penuh; atomic;
// riwayat edit; tanpa perubahan / stok kurang / dibatalkan ditolak tanpa mengubah apa pun
sqlite.prepare('UPDATE products SET stock_qty = 50, inventory_value = ? WHERE id = ?').run(50 * 1750 * 1000, kopi.product.id);
sqlite.prepare('UPDATE products SET stock_qty = 4500, inventory_value = ? WHERE id = ?').run(4500 * 26500, telur.product.id);
const sale = transaksi.recordSale({ items: [{ productId: kopi.product.id, qty: 3, mode: 'sisa' }, { productId: telur.product.id, qty: 500, mode: 'sisa' }], updatedAt: '' }, { method: 'TUNAI', received: 100000 }, new Date());
const val = (id) => q1('SELECT stock_qty s, inventory_value v FROM products WHERE id = ?', id);
const rp = (mili) => Math.floor((mili + 500) / 1000);
const kBefore = val(kopi.product.id);
const tBefore = val(telur.product.id);
const oldHpp = q1('SELECT total_hpp h FROM transactions WHERE id = ?', sale.id).h;
const edited = transaksi.updateSale(sale.id, { items: [{ productId: kopi.product.id, qty: 5, mode: 'sisa' }], updatedAt: '' }, new Date());
const after = baca.getTransaction(sale.id);
const kAfter = val(kopi.product.id);
const tAfter = val(telur.product.id);
ok('edit: kopi 3 → 5 (stok −2), telur dihapus (stok +500), total & kembalian baru', edited.ok && after.total === 10000 && after.changeAmount === 90000 && after.cashReceived === 100000 && kAfter.s === kBefore.s - 2 && tAfter.s === tBefore.s + 500 && after.items.length === 1);
ok('edit: nilai persediaan bersambung (perubahan nilai = HPP lama − HPP baru)', rp(kAfter.v) - rp(kBefore.v) + rp(tAfter.v) - rp(tBefore.v) === oldHpp - after.totalHpp);
ok('edit: riwayat tersimpan (total sebelum → sesudah, daftar perubahan)', after.edits.length === 1 && after.edits[0].totalAfter === 10000 && after.edits[0].changes.includes('Kopi Uji: 3 pcs → 5 pcs') && after.edits[0].changes.some((c) => c.startsWith('Telur Uji') && c.endsWith('dihapus')));
const editRows = () => q1('SELECT COUNT(*) n FROM transaction_edits').n;
const e0 = editRows();
ok('edit tanpa perubahan → ditolak, tidak ada riwayat baru', transaksi.updateSale(sale.id, { items: [{ productId: kopi.product.id, qty: 5, mode: 'sisa' }], updatedAt: '' }, new Date()).reason === 'unchanged' && editRows() === e0);
const tooMany = transaksi.updateSale(sale.id, { items: [{ productId: kopi.product.id, qty: 5 + kAfter.s + 1, mode: 'sisa' }], updatedAt: '' }, new Date());
ok('edit melebihi stok → ditolak (nama produk), tidak ada yang berubah', tooMany.reason === 'stock' && tooMany.productName === 'Kopi Uji' && editRows() === e0 && JSON.stringify(val(kopi.product.id)) === JSON.stringify(kAfter) && baca.getTransaction(sale.id).total === 10000);
transaksi.cancelSale(sale.id, 'uji');
ok('edit transaksi dibatalkan → ditolak', transaksi.updateSale(sale.id, { items: [{ productId: kopi.product.id, qty: 1, mode: 'sisa' }], updatedAt: '' }, new Date()).reason === 'gone' && qa('PRAGMA foreign_key_check').length === 0);

// Catatan kasDb Laporan (migrasi 8, L-07): simpan, aturan tabel, batal, dan dibaca Laporan dengan SQL sungguhan
const kasDb = fresh('db/catatan-kas.ts');
const kasDay = new Date();
const listrikKas = kasDb.addCashEntry({ kind: 'PENGELUARAN', category: 'LISTRIK_AIR', account: 'TUNAI', amount: 200000, date: kasDay, note: 'token' });
const modalKas = kasDb.addCashEntry({ kind: 'PEMASUKAN', category: 'MODAL_AWAL', account: 'TUNAI', amount: 500000, date: kasDay, note: '' });
const pindahKas = kasDb.addTransfer({ from: 'QRIS', amount: 50000, date: kasDay, note: '' });
ok('catatan kasDb: pengeluaran, pemasukan, pindahKas uang tersimpan', listrikKas.ok && modalKas.ok && pindahKas.ok && q1('SELECT COUNT(*) n FROM cash_entries').n === 3);
ok('catatan kasDb: tanggal = awal hari jam HP; pindahKas QRIS → TUNAI', q1('SELECT entry_date d FROM cash_entries WHERE id = ?', listrikKas.id).d === new Date(kasDay.getFullYear(), kasDay.getMonth(), kasDay.getDate()).toISOString() && q1('SELECT account a, to_account t, category c FROM cash_entries WHERE id = ?', pindahKas.id).t === 'TUNAI');
ok('catatan kasDb: isian salah ditolak sebelum disimpan (Lainnya tanpa keterangan)', kasDb.addCashEntry({ kind: 'PENGELUARAN', category: 'LAINNYA', account: 'TUNAI', amount: 1000, date: kasDay, note: ' ' }).field === 'note' && q1('SELECT COUNT(*) n FROM cash_entries').n === 3);
let rejKas = 0;
for (const sql of [
  "INSERT INTO cash_entries (id, kind, category, account, to_account, amount, entry_date, created_at, updated_at, device_id) VALUES ('x1', 'PINDAH', NULL, 'TUNAI', 'TUNAI', 1, 'd', 'c', 'u', 'h')",
  "INSERT INTO cash_entries (id, kind, category, account, to_account, amount, entry_date, created_at, updated_at, device_id) VALUES ('x2', 'PENGELUARAN', 'SEWA', 'TUNAI', 'QRIS', 1, 'd', 'c', 'u', 'h')",
  "INSERT INTO cash_entries (id, kind, category, account, to_account, amount, entry_date, created_at, updated_at, device_id) VALUES ('x3', 'PENGELUARAN', 'SEWA', 'TUNAI', NULL, 0, 'd', 'c', 'u', 'h')",
]) {
  try {
    sqlite.exec(sql);
  } catch {
    rejKas++;
  }
}
ok('catatan kasDb: aturan tabel menolak pindahKas ke akun sendiri, akun tujuan di pengeluaran, nominal 0', rejKas === 3);
const lapKas = fresh('db/laporan-data.ts');
const halKas = fresh('domain/laporan-halaman.ts');
const kasFrom = new Date(kasDay.getFullYear(), kasDay.getMonth(), kasDay.getDate());
const kasTo = new Date(kasDay.getFullYear(), kasDay.getMonth(), kasDay.getDate() + 1);
const rKas = halKas.buildReport(lapKas.reportSource(kasFrom, kasTo), kasFrom, kasTo);
ok('Laporan membaca catatan kasDb: Beban 200.000, pindahKas 50.000 masuk Kas Tunai', rKas.expenses.entries === 200000 && rKas.cash.accounts.TUNAI.in >= 550000 && rKas.cash.accounts.QRIS.out >= 50000);
ok('batalkan catatan: tersimpan sebagai DIBATALKAN, keluar dari Laporan; dua kali → false', kasDb.cancelCashEntry(listrikKas.id) && !kasDb.cancelCashEntry(listrikKas.id) && q1('SELECT status s FROM cash_entries WHERE id = ?', listrikKas.id).s === 'DIBATALKAN' && halKas.buildReport(lapKas.reportSource(kasFrom, kasTo), kasFrom, kasTo).expenses.entries === 0);
ok('rincian penyesuaian dibaca dari riwayat stok (tanpa Stok Awal / Barang Masuk)', Array.isArray(lapKas.adjustmentDetails(new Date(0), kasTo)) && lapKas.adjustmentDetails(new Date(0), kasTo).every((a) => a.reason !== 'STOK_AWAL' && a.reason !== 'BARANG_MASUK'));

// Batalkan Pencatatan Barang Masuk (migrasi 9, Log Q-94 B, Q-197 h) dengan SQL sungguhan
const beli = fresh('db/pembelian.ts');
const gulaNew = produk6.addProduct({ name: 'Gula Batal Uji', categoryId: cat.id, unit: 'pcs', price: 4000, stock: 5, minStock: 0, cost: 1000, barcode: '' });
const gulaId = gulaNew.product.id;
const salah = produk6.adjustStock(gulaId, { direction: 'tambah', qty: 5, reason: 'BARANG_MASUK', totalCost: 25000, note: '' });
const salahId = q1("SELECT id FROM stock_adjustments WHERE product_id = ? AND reason = 'BARANG_MASUK' ORDER BY created_at DESC LIMIT 1", gulaId).id;
const pv0 = beli.purchaseCancelPreview(salahId);
ok('batal BM: rencana tanpa penjualan sesudahnya → stok 10 → 5, Harga Modal Rp3.000 → Rp1.000, selisih 0', salah.ok && pv0.ok && pv0.stockAfter === 5 && pv0.costNow === 3000 && pv0.costAfter === 1000 && pv0.difference === 0);
cartOf([{ productId: gulaId, qty: 5, mode: 'sisa' }]);
const jualGula = transaksi.saveSale({ method: 'TUNAI', received: 50000 });
const pv1 = beli.purchaseCancelPreview(salahId);
ok('batal BM: sesudah terjual 5 pcs (HPP Rp15.000) → stok 0, nilai 0, selisih −Rp10.000 (contoh spesifikasi)', jualGula.ok && pv1.ok && pv1.stockAfter === 0 && pv1.valueAfter === 0 && pv1.difference === -10000);
const batalBm = beli.cancelPurchase(salahId);
const gulaRow = q1('SELECT stock_qty s, inventory_value v, last_purchase_price l FROM products WHERE id = ?', gulaId);
ok('batal BM tersimpan: stok 0, nilai 0, Harga Beli Terakhir kembali Rp1.000, BM berstatus DIBATALKAN, satu riwayat pembatalan', batalBm.ok && batalBm.difference === -10000 && gulaRow.s === 0 && gulaRow.v === 0 && gulaRow.l === 1000 && q1('SELECT status s FROM stock_adjustments WHERE id = ?', salahId).s === 'DIBATALKAN' && q1('SELECT COUNT(*) n FROM purchase_cancellations WHERE adjustment_id = ?', salahId).n === 1);
ok('batal BM: Uang Keluar Rp25.000 hilang dari Pembelian Barang', !lapKas.purchaseData(new Date(Date.now() + 60_000)).some((r) => r.status === 'VALID' && r.totalCost === 25000 && r.productName === 'Gula Batal Uji'));
const selisihRows = beli.purchaseCancelAdjustments(new Date(0), new Date(Date.now() + 60_000));
ok('batal BM: selisih masuk Penyesuaian Persediaan sebagai −Rp10.000 (menambah laba)', lr.inventoryAdjustment(selisihRows) === -10000 && lapKas.reportSource(new Date(0), new Date(Date.now() + 60_000)).adjustments.some((a) => a.reason === 'SELISIH_BATAL_BARANG_MASUK'));
ok('batal BM dua kali → ditolak dengan penjelasan, tidak ada riwayat ganda', !beli.cancelPurchase(salahId).ok && q1('SELECT COUNT(*) n FROM purchase_cancellations').n === 1);
produk6.adjustStock(gulaId, { direction: 'tambah', qty: 3, reason: 'BARANG_MASUK', totalCost: 3000, note: '' });
produk6.adjustStock(gulaId, { direction: 'tambah', qty: 2, reason: 'BARANG_MASUK', totalCost: 2000, note: '' });
const lama = qa("SELECT id FROM stock_adjustments WHERE product_id = ? AND reason = 'BARANG_MASUK' AND status = 'VALID' ORDER BY created_at, id", gulaId);
const pvLama = beli.purchaseCancelPreview(lama[0].id);
ok('batal BM: bukan Barang Masuk terakhir → ditolak (pakai Koreksi Stok)', lama.length === 2 && (!pvLama.ok || lama[0].id === lama[1].id) && qa('PRAGMA foreign_key_check').length === 0);

// Rencana Belanja / Sedang / Riwayat (migrasi 10, Fitur 4, Log Q-206–Q-219) dengan SQL sungguhan: satu sumber kebenaran
// "belum masuk stok", Barang Masuk tidak bisa ganda, Masukkan semua ke stok atomic, syarat Hapus Produk dari tabel
const belanja = fresh('db/belanja.ts');
const prodB = withCategoryAndStock(fresh('db/produk.ts'));
const mie = prodB.addProduct({ name: 'Mie Belanja Uji', categoryId: cat.id, unit: 'pcs', price: 3500, stock: 2, minStock: 10, cost: 2500, barcode: '' }).product.id;
const minyak = prodB.addProduct({ name: 'Minyak Belanja Uji', categoryId: cat.id, unit: 'pcs', price: 20000, stock: 1, minStock: 5, cost: 17000, barcode: '' }).product.id;
const garam = prodB.addProduct({ name: 'Garam Belanja Uji', categoryId: cat.id, unit: 'pcs', price: 3000, stock: 0, minStock: 4, cost: 2000, barcode: '' }).product.id;
// Indeks "satu belanja berjalan" dari migrasi 10 dilepas migrasi 14 (Log Q-237)
ok('belanja: tabel migrasi 10 ada; indeks satu belanja berjalan sudah dilepas (migrasi 14)', ['shopping_plan_items', 'shopping_sessions', 'shopping_items'].every((t) => !!q1(`SELECT 1 x FROM sqlite_master WHERE name = '${t}'`)) && !q1("SELECT 1 x FROM sqlite_master WHERE name = 'shopping_sessions_one_active'"));
ok('belanja: masuk Rencana (produk sama dua kali → sekali)', belanja.addToPlan([{ productId: mie, target: 18 }, { productId: minyak, target: 9 }, { productId: mie, target: 5 }, { productId: garam, target: 8 }]) === 3 && belanja.listPlan().length === 3);
let dupRejected = false;
try {
  sqlite.prepare("INSERT INTO shopping_plan_items (id, product_id, target_qty, created_at, updated_at, device_id) VALUES ('x', ?, 1, 'a', 'a', 'd')").run(mie);
} catch {
  dupRejected = true;
}
ok('belanja: database menolak rencana ganda untuk produk yang sama', dupRejected);
const garamPlan = belanja.listPlan().find((r) => r.productId === garam);
const setPerkiraan = belanja.updatePlanItem(garamPlan.id, 8, 1500).ok && belanja.listPlan().find((r) => r.productId === garam).estimatedPrice === 1500;
ok('belanja: Perkiraan Harga Beli tersimpan lalu bisa dikosongkan (Log Q-225)', setPerkiraan && belanja.updatePlanItem(garamPlan.id, 8, null).ok && belanja.listPlan().find((r) => r.productId === garam).estimatedPrice === null);
ok('belanja: syarat hapus produk dari tabel (rencana)', JSON.stringify(belanja.shoppingPlaces(mie)) === '["rencana"]' && !prodB.archiveProduct(garam).ok);
ok('belanja: Mulai Belanja tanpa produk dicentang ditolak (Log Q-230)', !belanja.startShopping({ planIds: [] }).ok && belanja.activeSessions().length === 0);
ok(
  'belanja: Mulai Belanja → Sedang (Didapat = Target) + Tempat belanja, Rencana kosong; tanpa produk ditolak',
  belanja.startShopping({ planIds: belanja.listPlan().map((r) => r.id), place: 'Pasar Induk' }).ok && belanja.activeSessions()[0].items.length === 3 && belanja.activeSessions()[0].place === 'Pasar Induk' && belanja.listPlan().length === 0 && !belanja.startShopping({ planIds: [] }).ok,
);
const sesi = belanja.activeSessions()[0];
const it = Object.fromEntries(sesi.items.map((i) => [i.productId, i]));
ok('belanja: Sedang Belanja Total Biaya otomatis = Didapat × Harga Beli Terakhir', it[mie].got === 18 && it[mie].cost === 18 * 2500);
ok('belanja: ubah kartu (Didapat manual) & tandai Garam tidak didapat', belanja.updateShoppingItem(it[minyak].id, { target: 9, got: 8, gotManual: true, cost: 136000, costManual: true }).ok && belanja.setNotObtained(it[garam].id, true).ok);
ok('belanja: syarat hapus produk (sedang)', JSON.stringify(belanja.shoppingPlaces(minyak)) === '["sedang"]');
ok('belanja: Selesaikan → Riwayat; Garam kembali ke Rencana dengan Target semula', belanja.finishShopping(sesi.id, 'QRIS').ok && belanja.activeSessions().length === 0 && belanja.listPlan().length === 1 && belanja.listPlan()[0].productId === garam && belanja.listPlan()[0].target === 8);
const riwayat = belanja.historySessions()[0];
ok('belanja: Riwayat berisi 2 produk didapat (tanpa yang tidak didapat), semua belum masuk stok', riwayat.items.length === 2 && riwayat.items.every((i) => !i.inStock));
ok('belanja: belanja tertunda terbaca Sesuaikan Stok (P-08) + syarat hapus (riwayat)', belanja.pendingPurchases(mie).length === 1 && JSON.stringify(belanja.shoppingPlaces(mie)) === '["riwayat"]');
// Sesuaikan Stok per produk (mode Riwayat) lalu coba lagi → ditolak "sudah masuk stok"
const p1 = belanja.pendingPurchases(mie)[0];
const satu = prodB.adjustStock(mie, { direction: 'tambah', qty: p1.qty, reason: 'BARANG_MASUK', totalCost: p1.totalCost, note: '' }, { source: 'RIWAYAT_BELANJA', shoppingItemId: p1.id, purchaseDate: p1.date });
const dua = prodB.adjustStock(mie, { direction: 'tambah', qty: p1.qty, reason: 'BARANG_MASUK', totalCost: p1.totalCost, note: '' }, { source: 'RIWAYAT_BELANJA', shoppingItemId: p1.id, purchaseDate: p1.date });
ok('belanja: Barang Masuk dari Riwayat sekali saja (kedua → stocked, stok tidak berubah lagi)', satu.ok && !dua.ok && 'stocked' in dua && q1('SELECT stock_qty s FROM products WHERE id = ?', mie).s === 20 && belanja.pendingPurchases(mie).length === 0);
ok('belanja: Uang Keluar bertanggal selesai belanja', q1("SELECT cash_out_date d FROM stock_adjustments WHERE shopping_item_id = ?", p1.id).d === p1.date);
// Log Q-319: "Dibayar dari" Saldo QRIS saat Selesaikan → Barang Masuk dari belanja itu tercatat dari Saldo QRIS
ok('Q-319: Barang Masuk dari belanja "Dibayar dari Saldo QRIS" → akun QRIS', q1("SELECT cash_account a FROM stock_adjustments WHERE shopping_item_id = ?", p1.id).a === 'QRIS');
// Masukkan semua ke stok: satu item sudah masuk → seluruhnya batal (atomic), stok Minyak tidak berubah
const minyakItem = riwayat.items.find((i) => i.productId === minyak).id;
const mieItem = riwayat.items.find((i) => i.productId === mie).id;
const stokMinyak0 = q1('SELECT stock_qty s FROM products WHERE id = ?', minyak).s;
const gagal = belanja.stockAllFromHistory([minyakItem, mieItem]);
ok('belanja: Masukkan semua ditolak bila satu sudah masuk stok → tidak ada yang tersimpan', !gagal.ok && q1('SELECT stock_qty s FROM products WHERE id = ?', minyak).s === stokMinyak0 && !q1('SELECT 1 x FROM stock_adjustments WHERE shopping_item_id = ?', minyakItem));
const berhasil = belanja.stockAllFromHistory([minyakItem]);
ok('Q-319: Masukkan semua memakai akun belanjanya (QRIS)', berhasil.ok && q1("SELECT cash_account a FROM stock_adjustments WHERE shopping_item_id = ?", minyakItem).a === 'QRIS');
ok('belanja: Masukkan semua (yang tertunda) tersimpan = hasil Sesuaikan Stok (stok + 8, Harga Beli Terakhir Rp17.000)', berhasil.ok && q1('SELECT stock_qty s, last_purchase_price l FROM products WHERE id = ?', minyak).s === stokMinyak0 + 8 && q1('SELECT last_purchase_price l FROM products WHERE id = ?', minyak).l === 17000);
ok('belanja: Riwayat kini semua Stok Sudah Disesuaikan', belanja.historySessions()[0].items.every((i) => i.inStock));
// Batalkan Barang Masuk dari Laporan → item tertunda lagi (satu sumber kebenaran)
const beliB = fresh('db/pembelian.ts');
const bmMinyak = q1('SELECT id FROM stock_adjustments WHERE shopping_item_id = ?', minyakItem).id;
const batalB = beliB.cancelPurchase(bmMinyak);
ok('belanja: Barang Masuk dibatalkan dari Laporan → item Riwayat tertunda lagi', batalB.ok && belanja.pendingPurchases(minyak).length === 1 && !belanja.historySessions()[0].items.find((i) => i.id === minyakItem).inStock);
// Batalkan Belanja: semua produk kembali ke Rencana (yang sudah ada di Rencana tidak dobel)
belanja.addToPlan([{ productId: mie, target: 5 }]);
// Log Q-230: hanya Garam yang dicentang → Mie tetap di Rencana; Batalkan → Garam kembali, tanpa dobel
const garamRencana = belanja.listPlan().find((r) => r.productId === garam);
ok(
  'belanja: mulai hanya Garam (Mie tetap di Rencana) lalu Batalkan → kembali ke Rencana tanpa dobel',
  (() => {
    const r = belanja.startShopping({ planIds: [garamRencana.id] });
    return r.ok && belanja.activeSessions()[0].items.length === 1 && belanja.listPlan().length === 1 && belanja.listPlan()[0].productId === mie && belanja.cancelShopping(r.sessionId).ok && belanja.listPlan().length === 2 && belanja.activeSessions().length === 0;
  })(),
);
// Log Q-237: dua belanja berjalan bersamaan (database tidak lagi menolak), tambah ke kelompok yang berjalan, pindah barang
// tidak didapat ke kelompok lain (tetap satu produk satu kelompok), selesai/batal per kelompok
{
  const rGaram = belanja.listPlan().find((r) => r.productId === garam);
  const rMie = belanja.listPlan().find((r) => r.productId === mie);
  const a = belanja.startShopping({ planIds: [rGaram.id], place: 'Pasar Induk' });
  const b = belanja.startShopping({ planIds: [], place: null, moveItemIds: [] });
  const b2 = belanja.startShopping({ planIds: [rMie.id] });
  const group = (id) => belanja.activeSessions().find((g) => g.id === id);
  ok('belanja Q-237: dua kelompok berjalan bersamaan (Pasar Induk + toko belum ditulis)', a.ok && !b.ok && b2.ok && belanja.activeSessions().length === 2 && group(a.sessionId).place === 'Pasar Induk' && group(b2.sessionId).place === null);
  // Ditambahkan dengan sengaja walau Minyak masih di alur belanja (pintu B setelah konfirmasi, Log Q-312 B)
  belanja.addToPlan([{ productId: minyak, target: 4 }], { allowBought: true });
  const rMinyak = belanja.listPlan().find((r) => r.productId === minyak);
  const tambah = belanja.startShopping({ planIds: [rMinyak.id], sessionId: a.sessionId });
  ok('belanja Q-237: tambah ke kelompok yang berjalan (Minyak masuk Pasar Induk, posisi di belakang)', tambah.ok && tambah.sessionId === a.sessionId && group(a.sessionId).items.map((i) => i.productId).join() === [garam, minyak].join());
  const garamItem = group(a.sessionId).items.find((i) => i.productId === garam);
  belanja.setNotObtained(garamItem.id, true);
  const pindah = belanja.startShopping({ planIds: [], moveItemIds: [garamItem.id], sessionId: b2.sessionId });
  const [ga, gb] = [group(a.sessionId), group(b2.sessionId)];
  ok('belanja Q-237: Garam tidak didapat di Pasar Induk → dipindah ke kelompok lain, jadi didapat, tidak dobel', pindah.ok && !ga.items.some((i) => i.productId === garam) && gb.items.filter((i) => i.productId === garam).length === 1 && !gb.items.find((i) => i.productId === garam).notObtained);
  // Q-305: produk yang sedang dibelanjakan dilewati tanpa izin; Q-312 B: boleh ditambahkan dengan sengaja (allowBought)
  ok('Q-305: produk sedang dibelanjakan dilewati addToPlan tanpa izin', belanja.addToPlan([{ productId: garam, target: 3 }]) === 0);
  ok('Q-312 B: dengan izin (pintu B setelah konfirmasi) ditambahkan', belanja.addToPlan([{ productId: garam, target: 3 }], { allowBought: true }) === 1);
  const rGaram2 = belanja.listPlan().find((r) => r.productId === garam);
  ok('belanja Q-237: produk yang sudah ada di kelompok tujuan ditolak dengan alasan', !belanja.startShopping({ planIds: [rGaram2.id], sessionId: b2.sessionId }).ok);
  belanja.removeFromPlan(rGaram2.id);
  ok('belanja Q-237: Batalkan satu kelompok, kelompok lain tetap berjalan', belanja.cancelShopping(a.sessionId).ok && belanja.activeSessions().length === 1 && belanja.activeSessions()[0].id === b2.sessionId);
  ok('belanja Q-237: kelompok yang sudah dibatalkan tidak bisa dibatalkan lagi (dijelaskan)', !belanja.cancelShopping(a.sessionId).ok);
  ok('belanja Q-237: Batalkan kelompok terakhir → semua kembali ke Rencana', belanja.cancelShopping(b2.sessionId).ok && belanja.activeSessions().length === 0 && belanja.listPlan().length === 3);
}
ok('belanja: rujukan antartabel sah', qa('PRAGMA foreign_key_check').length === 0);

// Loyalitas (migrasi 11, Fitur 5, Log Q-210–Q-212) dengan SQL sungguhan: periode, aturan tanggal, metrik dari transaksi
const loyal = fresh('db/loyalitas.ts');
const metr = fresh('domain/loyalitas.ts');
const hariIni = new Date();
const k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pStart = k(new Date(hariIni.getFullYear(), hariIni.getMonth() - 1, 1));
const pEnd = k(new Date(hariIni.getFullYear() + 1, hariIni.getMonth() - 1, 0));
ok('loyalitas: periode pertama tersimpan; tanggal terbalik ditolak database & kode', loyal.createPeriod('Periode Uji', pStart, pEnd).ok && !loyal.createPeriod('Salah', '2030-05-02', '2030-05-01').ok);
const nextOk = loyal.createPeriod('Periode Uji 2', k(new Date(hariIni.getFullYear() + 1, hariIni.getMonth() - 1, 1)), k(new Date(hariIni.getFullYear() + 2, hariIni.getMonth() - 1, 0)));
const gap = loyal.createPeriod('Bercelah', '2099-01-05', '2099-12-31');
const clash = loyal.createPeriod('Bertabrakan', pStart, pEnd);
ok('loyalitas: periode berikutnya harus berurutan; bercelah / bertabrakan ditolak', nextOk.ok && !gap.ok && gap.problem === 'TIDAK_BERURUTAN' && !clash.ok && clash.problem === 'BERTABRAKAN' && loyal.listPeriods().length === 2);
let badDate = false;
try {
  sqlite.prepare("INSERT INTO loyalty_periods (id, name, start_date, end_date, created_at, updated_at, device_id) VALUES ('x', 'X', '2030-02-01', '2030-01-01', 'a', 'a', 'd')").run();
} catch {
  badDate = true;
}
ok('loyalitas: database menolak Tanggal Mulai setelah Tanggal Selesai', badDate);
// Periode yang mencakup semua tanggal: semua transaksi terbaca (Log Q-439: hanya yang menyentuh periode yang dibaca)
const ltx = loyal.loyaltyTransactions({ start: '2000-01-01', end: '2999-12-31' });
// Log Q-232: semua transaksi sah dihitung pada tanggal transaksinya, termasuk hutang yang belum lunas
const sqlValid = q1("SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM transactions WHERE status = 'VALID'");
// Periode yang mencakup semua tanggal: setiap transaksi Valid dihitung di Pembelian & Transaksi (`countedIn` diganti
// `profitPlacement`, Log Q-247 B; temuan uji menyeluruh B.2, 27/11/2026)
const allTime = { start: '2000-01-01', end: '2999-12-31' };
const counted = ltx.filter((t) => ['received', 'pending', 'paidLater'].includes(metr.profitPlacement(t, allTime)));
ok('loyalitas: transaksi terbaca dari SQL; yang dihitung = semua yang Valid (Log Q-232)', ltx.length === q1('SELECT COUNT(*) n FROM transactions').n && counted.length === sqlValid.n && counted.reduce((a, t) => a + t.total, 0) === sqlValid.s);
const belumLunas = ltx.find((t) => t.paymentMethod === 'HUTANG' && t.paymentStatus === 'BELUM_LUNAS');
const lunas = ltx.find((t) => t.paymentMethod === 'HUTANG' && t.paymentStatus === 'LUNAS');
ok('loyalitas: keuntungan hutang belum lunas menunggu, hutang lunas diterima (Log Q-232)', (!belumLunas || !metr.isProfitReceived(belumLunas)) && (!lunas || metr.isProfitReceived(lunas)));
// Log Q-374: keuntungan yang menunggu lunas = keadaan hari ini, juga di periode yang tidak memuat transaksinya (di sini
// periode jauh di masa depan): jumlahnya = Σ keuntungan hutang Valid yang belum lunas menurut SQL
const future = { start: '2999-01-01', end: '2999-12-31' };
// Dibaca untuk periode itu sendiri: hutang yang belum lunas tetap ikut walau dibuat di luar periode (Log Q-439)
const waiting = loyal.loyaltyTransactions(future).filter((t) => metr.profitPlacement(t, future) === 'pendingOutside').reduce((a, t) => a + t.profit, 0);
ok('loyalitas: keuntungan menunggu lunas = Σ keuntungan hutang belum lunas di SQL (Log Q-374)', waiting === q1("SELECT COALESCE(SUM(profit),0) s FROM transactions WHERE status = 'VALID' AND payment_method = 'HUTANG' AND payment_status = 'BELUM_LUNAS'").s);

// Pesanan (migrasi 15, Log Q-285, Q-294): pindahan pratinjau, simpan/ubah, nomor, dibayar atomic, dibatalkan = status
{
  const pel = fresh('db/pelanggan.ts');
  const siti = pel.addCustomer('Siti Pesanan', '');
  const now = new Date().toISOString();
  const pOrder = (id, customerId, number) => ({ id, number, customerId, customerName: 'Siti Pesanan', items: [{ productId: 'x', qty: 1, mode: 'sisa' }], lines: [{ name: 'Barang', qtyText: '1 pcs', amount: 1000 }], total: 1000, createdAt: now });
  // Pesanan pratinjau di penyimpanan kecil: yang pelanggannya ada dipindah, yang tidak ada dilewati, kunci dihapus
  kv.set('pratinjau.pesanan', JSON.stringify([pOrder('psn-pratinjau', siti.customer.id, 'PSN-000000-01'), pOrder('psn-yatim', 'tidak-ada', 'PSN-000000-02')]));
  const pesanan = fresh('db/pesanan.ts');
  const moved = pesanan.listOrders();
  ok('pesanan: pratinjau dipindah ke tabel (yang pelanggannya ada), kunci lama dihapus', moved.length === 1 && moved[0].id === 'psn-pratinjau' && !kv.has('pratinjau.pesanan'));
  const dp = fresh('domain/pesanan.ts');
  const day = new Date();
  const n1 = dp.nextOrderNumber(day, pesanan.orderNumbersWithPrefix(dp.orderNumberPrefix(day)));
  pesanan.saveOrder({ ...pOrder('psn-1', siti.customer.id, n1), items: [] });
  const n2 = dp.nextOrderNumber(day, pesanan.orderNumbersWithPrefix(dp.orderNumberPrefix(day)));
  ok('pesanan: nomor urut per hari dari tabel', /-01$/.test(n1) && /-02$/.test(n2));
  pesanan.saveOrder({ ...pesanan.getOrder('psn-1'), total: 5000 });
  ok('pesanan: ubah = baris sama (nomor tetap), bukan baris baru', q1("SELECT COUNT(*) n FROM orders WHERE id = 'psn-1'").n === 1 && pesanan.getOrder('psn-1').total === 5000 && pesanan.getOrder('psn-1').number === n1);
  // Dibayar lewat simpan penjualan (satu transaksi database)
  const prod = withCategoryAndStock(fresh('db/produk.ts'));
  const cat2 = prod.listCategories()[0];
  const gula = prod.addProduct({ name: 'Gula Pesanan', categoryId: cat2.id, unit: 'pcs', price: 5000, stock: 10, minStock: 0, cost: 4000, barcode: '' });
  const kr = fresh('db/keranjang.ts');
  kr.saveCart({ items: [{ productId: gula.product.id, qty: 1, mode: 'sisa' }], customerId: siti.customer.id, updatedAt: now });
  const paid = fresh('db/transaksi.ts').saveSale({ method: 'TUNAI', received: 5000 }, 'psn-1');
  const row = q1("SELECT status s, transaction_id t FROM orders WHERE id = 'psn-1'");
  ok('pesanan: dibayar bersama penjualan → DIBAYAR + transaksinya, hilang dari daftar', paid.ok && row.s === 'DIBAYAR' && row.t === paid.id && !pesanan.getOrder('psn-1') && pesanan.countOpenOrders() === 1);
  pesanan.cancelOrder('psn-pratinjau');
  ok('pesanan: dibatalkan = status DIBATALKAN (tidak dihapus)', q1("SELECT status s FROM orders WHERE id = 'psn-pratinjau'").s === 'DIBATALKAN' && pesanan.countOpenOrders() === 0);
  ok('pesanan: nomor tidak dipakai ulang setelah dibayar / dibatalkan', /-02$/.test(dp.nextOrderNumber(day, pesanan.orderNumbersWithPrefix(dp.orderNumberPrefix(day)))));
  let badStatus = false;
  try {
    sqlite.prepare("UPDATE orders SET status = 'SALAH' WHERE id = 'psn-1'").run();
  } catch {
    badStatus = true;
  }
  ok('pesanan: database menolak status tak dikenal; rujukan sah', badStatus && qa('PRAGMA foreign_key_check').length === 0);
}

// Log Q-319: Barang Masuk mode Manual "Dibayar dari Saldo QRIS"; tanpa pilihan = Kas Tunai; database menolak akun lain
{
  const manualQris = prodB.adjustStock(mie, { direction: 'tambah', qty: 1, reason: 'BARANG_MASUK', totalCost: 2500, note: '' }, { source: 'MANUAL', cashAccount: 'QRIS' });
  const lastAcc = () => q1("SELECT cash_account a FROM stock_adjustments WHERE product_id = ? AND reason = 'BARANG_MASUK' ORDER BY created_at DESC, rowid DESC LIMIT 1", mie).a;
  const accQris = lastAcc();
  const manualTunai = prodB.adjustStock(mie, { direction: 'tambah', qty: 1, reason: 'BARANG_MASUK', totalCost: 2500, note: '' });
  ok('Q-319: Barang Masuk Manual memakai akun pilihan (QRIS), tanpa pilihan Kas Tunai', manualQris.ok && accQris === 'QRIS' && manualTunai.ok && lastAcc() === 'TUNAI');
  const rows = fresh('db/laporan-data.ts').purchaseData(new Date(Date.now() + 86400000));
  ok('Q-319: data Laporan membawa akun setiap Barang Masuk', rows.some((r) => r.account === 'QRIS') && rows.some((r) => r.account === 'TUNAI'));
  let badAcc = false;
  try {
    sqlite.prepare("UPDATE stock_adjustments SET cash_account = 'BANK' WHERE product_id = ?").run(mie);
  } catch {
    badAcc = true;
  }
  ok('Q-319: database menolak akun selain TUNAI/QRIS', badAcc);
}

// Log Q-439 (migrasi 19): ringkasan Uang Masuk per jam yang dijaga trigger = jumlah langsung dari tabel transaksi & pembayaran
function checkCashSummary(label, expectRows) {
  const fromTables = new Map();
  for (const r of sqlite.prepare("SELECT substr(created_at, 1, 13) h, payment_method m, SUM(total) a, SUM(mdr_fee) d FROM transactions WHERE status = 'VALID' AND payment_method IN ('TUNAI', 'QRIS') GROUP BY 1, 2").all()) fromTables.set(`${r.h}|${r.m}|JUAL`, `${r.a}|${r.d}`);
  for (const r of sqlite.prepare("SELECT substr(p.paid_at, 1, 13) h, p.method m, p.kind k, SUM(p.amount) a, SUM(p.mdr_fee) d FROM debt_payments p JOIN transactions t ON t.id = p.transaction_id WHERE p.status = 'VALID' AND t.status = 'VALID' GROUP BY 1, 2, 3").all()) fromTables.set(`${r.h}|${r.m}|${r.k}`, `${r.a}|${r.d}`);
  const summary = new Map(sqlite.prepare('SELECT hour h, method m, kind k, amount a, mdr d FROM cash_in_hourly WHERE amount <> 0 OR mdr <> 0').all().map((r) => [`${r.h}|${r.m}|${r.k}`, `${r.a}|${r.d}`]));
  ok(label, (fromTables.size > 0) === expectRows && fromTables.size === summary.size && [...fromTables].every(([key, value]) => summary.get(key) === value));
}
checkCashSummary('ringkasan Uang Masuk per jam (trigger) = jumlah dari tabel setelah jual, batal, edit, bayar & batal hutang, pesanan (Log Q-439)', true);

// Alat pratinjau: hapus semua produk ikut menghapus transaksi (tidak gagal karena rujukan)
require(path.join(src, 'preview/hapus-produk.ts')).deleteAllProducts();
ok('hapus semua produk (pratinjau) berhasil', q1('SELECT COUNT(*) n FROM products').n === 0 && q1('SELECT COUNT(*) n FROM transactions').n === 0);
checkCashSummary('ringkasan Uang Masuk ikut kosong setelah semua transaksi dihapus (Log Q-439)', false);

console.log(fails.length ? `GAGAL ${fails.length} dari ${okCount + fails.length}:\n  ${fails.join('\n  ')}` : `SEMUA LOLOS · ${okCount} pemeriksaan migrasi + simpan transaksi`);
process.exit(fails.length ? 1 : 0);
