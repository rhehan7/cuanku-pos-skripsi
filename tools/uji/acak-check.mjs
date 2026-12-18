/**
 * Uji acak uang & stok: ribuan kejadian berurutan sembarang (jual, edit, batal, cicil hutang, sesuaikan stok, batal barang masuk,
 * catat kas, ganti pembulatan) lewat kode penyimpanan HP yang asli (db-hp.mjs). Setiap 150 kejadian semua angka dicocokkan:
 * transaksi, stok, nilai persediaan, kas, piutang, laporan, loyalitas, dan neraca (kas + piutang + persediaan = laba).
 * Dibuat saat audit terarah 07/12/2026. Jalankan: node --no-warnings tools/uji/acak-check.mjs [benih] [banyak kejadian]
 * (Node 22). Benih yang sama selalu menghasilkan urutan yang sama, jadi kegagalan bisa diulang.
 */
import { path, require, sqlite, src, withCategoryAndStock } from './db-hp.mjs';

const load = (rel) => require(path.join(src, rel));
sqlite.exec('PRAGMA foreign_keys = ON');
const produk = withCategoryAndStock(load('db/produk.ts'));
const pelanggan = load('db/pelanggan.ts');
const transaksi = load('db/transaksi.ts');
const baca = load('db/transaksi-baca.ts');
const hutang = load('db/hutang.ts');
const pembelian = load('db/pembelian.ts');
const kas = load('db/catatan-kas.ts');
const laporan = load('db/laporan-data.ts');
const halaman = load('domain/laporan-halaman.ts');
const pengaturan = load('db/pengaturan.ts');
const loyalitas = load('db/loyalitas.ts');
const domLoyal = load('domain/loyalitas.ts');
const { draftFromTransaction } = load('domain/edit-transaksi.ts');
const { inventoryAdjustment, isAdjustment } = load('domain/laba-rugi.ts');
const { toRupiah } = load('domain/nilai-persediaan.ts');

let seed = Number(process.argv[2] ?? 1);
const STEPS = Number(process.argv[3] ?? 1500);
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (l) => l[int(0, l.length - 1)];
const q1 = (sql, ...p) => sqlite.prepare(sql).get(...p);
const qa = (sql, ...p) => sqlite.prepare(sql).all(...p);
const fails = new Map();
const fail = (name, detail) => {
  if (!fails.has(name)) console.log('GAGAL', name, JSON.stringify(detail));
  fails.set(name, (fails.get(name) ?? 0) + 1);
};

const cat = produk.listCategories()[0];
const ids = [];
for (let i = 0; i < 12; i++) {
  const kg = i % 3 === 0;
  const price = int(5, 400) * 100;
  const packages = i % 2 ? [{ size: kg ? 250 : 3, price: Math.round((kg ? price / 4 : price * 3) * 0.95) }, { size: kg ? 1000 : 12, price: Math.round((kg ? price : price * 12) * 0.9) }] : [];
  const base = { name: `P${i}`, categoryId: cat.id, unit: kg ? 'kg' : 'pcs', price, stock: kg ? int(1, 40) * 137 : int(1, 80), minStock: 0, cost: Math.max(1, Math.round(price * (0.5 + rnd() * 0.6))), barcode: '' };
  const pk = kg ? [{ size: 2000, price: Math.round(price * 1.9) }, { size: 5000, price: Math.round(price * 4.5) }] : [{ size: 3, price: Math.round(price * 2.9) }, { size: 12, price: Math.round(price * 11) }];
  let r = produk.addProduct({ ...base, packages: i % 2 ? pk : [] });
  if (!r.ok) r = produk.addProduct({ ...base, packages: [] });
  if (!r.ok) throw new Error(JSON.stringify(r));
  ids.push(r.product.id);
}
const custs = ['A', 'B', 'C', 'D'].map((x) => pelanggan.addCustomer(`Cust ${x}`, '').customer.id);
pengaturan.saveMdrText('0,7');
const start = new Date(2026, 8, 1, 8).getTime();
let clock = start;
const RealDate = Date;
// Jam tiruan: maju sedikit setiap kejadian, supaya kejadian tersebar di banyak hari
globalThis.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [clock]));
  }
  static now() {
    return clock;
  }
};

const wide = () => [new Date(2020, 0, 1), new Date(2031, 0, 1)];
const report = (f, t) => halaman.buildReport(laporan.reportSource(f, t), f, t);
let soldEver = [];
const unitOf = new Map(ids.map((id) => [id, produk.getProduct(id).unit]));
const randQty = (id, max) => Math.max(1, Math.min(max, unitOf.get(id) === 'kg' ? pick([250, 500, 1000, int(1, 1500)]) : int(1, 6)));
const randItems = (extraHeld = new Map()) => {
  const n = int(1, 4);
  const chosen = new Set();
  while (chosen.size < n) chosen.add(pick(ids));
  const items = [];
  for (const id of chosen) {
    const avail = produk.getProduct(id).stock + (extraHeld.get(id) ?? 0);
    if (avail <= 0) continue;
    items.push({ productId: id, qty: randQty(id, avail), mode: pick(['sisa', 'semua']), ...(rnd() < 0.15 ? { customPrice: int(1, 200) * 100 } : {}) });
  }
  return items;
};

const counts = {};
const did = (k, ok) => {
  counts[`${k}${ok ? '' : ' (ditolak)'}`] = (counts[`${k}${ok ? '' : ' (ditolak)'}`] ?? 0) + 1;
};
function step() {
  clock += int(1, 180) * 60_000;
  const r = rnd();
  if (r < 0.36) {
    const items = randItems();
    if (!items.length) return;
    const cart = { items, updatedAt: '', ...(rnd() < 0.2 ? { extraDiscount: int(1, 20) * 100 } : {}), ...(rnd() < 0.6 ? { customerId: pick(custs) } : {}) };
    const kind = pick(['TUNAI', 'TUNAI', 'QRIS', 'HUTANG']);
    if (kind === 'HUTANG') cart.customerId ??= pick(custs);
    const pay = kind === 'TUNAI' ? { method: kind, received: 100_000_000 } : kind === 'QRIS' ? { method: kind } : { method: kind, paidNow: rnd() < 0.5 ? 0 : int(1, 50) * 100, paidWith: pick(['TUNAI', 'QRIS']) };
    const s = transaksi.recordSale(cart, pay, new Date());
    if (s.ok) soldEver.push(s.id);
    did('jual', s.ok);
  } else if (r < 0.52 && soldEver.length) {
    const tx = baca.getTransaction(pick(soldEver));
    if (tx.status !== 'VALID') return;
    const held = new Map(tx.items.map((i) => [i.productId, i.qty]));
    let d = draftFromTransaction({ items: tx.items, customerId: tx.customer?.id ?? null, extraDiscount: tx.extraDiscount }, new Date());
    const how = int(0, 4);
    if (how === 0) d = { ...d, customerId: pick(custs) };
    else if (how === 1) d = { ...d, items: randItems(held) };
    else if (how === 2 && d.items.length > 1) d = { ...d, items: d.items.slice(1) };
    else if (how === 3) d = { ...d, items: d.items.map((i) => ({ ...i, qty: Math.max(1, Math.min(produk.getProduct(i.productId).stock + held.get(i.productId), i.qty + int(-3, 3))) })) };
    else d = { ...d, extraDiscount: int(0, 10) * 100 || undefined };
    const stockBefore = ids.map((id) => produk.getProduct(id).stock);
    const e = transaksi.updateSale(tx.id, d, new Date());
    did('edit', e.ok);
    if (e.ok && how === 0) {
      const stockAfter = ids.map((id) => produk.getProduct(id).stock);
      if (stockBefore.join() !== stockAfter.join()) fail('ganti pelanggan menggerakkan stok', { tx: tx.number });
    }
  } else if (r < 0.58 && soldEver.length) {
    did('batal', transaksi.cancelSale(pick(soldEver), null));
  } else if (r < 0.7) {
    const debts = hutang.listDebts();
    if (!debts.length) return;
    const o = pick(pick(debts).open);
    const amount = rnd() < 0.4 ? o.remaining : int(1, o.remaining);
    did('cicil', hutang.payDebts([{ transactionId: o.transaction.id, amount }], pick(['TUNAI', 'QRIS'])).ok);
  } else if (r < 0.86) {
    const id = pick(ids);
    const tambah = rnd() < 0.65;
    const reason = tambah ? pick(['BARANG_MASUK', 'BARANG_MASUK', 'BARANG_MASUK', 'PEMBERIAN_SAMPEL', 'KOREKSI_STOK']) : pick(['BARANG_RUSAK', 'BARANG_HILANG', 'KOREKSI_STOK']);
    const qty = unitOf.get(id) === 'kg' ? int(1, 6000) : int(1, 30);
    did(`stok ${reason}`, produk.adjustStock(id, { direction: tambah ? 'tambah' : 'kurang', qty, reason, totalCost: int(1, 900) * 137, note: 'x' }, { source: 'MANUAL', cashAccount: pick(['TUNAI', 'QRIS']) }).ok);
  } else if (r < 0.92) {
    const list = qa("SELECT id FROM stock_adjustments WHERE reason = 'BARANG_MASUK' AND status = 'VALID'");
    if (list.length) did('batal barang masuk', pembelian.cancelPurchase(pick(list).id).ok);
  } else if (r < 0.97) {
    if (rnd() < 0.5) did('kas', kas.addCashEntry({ kind: 'PENGELUARAN', category: pick(['GAJI', 'SEWA', 'PRIBADI']), amount: int(1, 90) * 500, date: new Date(), note: '', account: pick(['TUNAI', 'QRIS']) }).ok);
    else did('pindah', kas.addTransfer({ from: pick(['TUNAI', 'QRIS']), amount: int(1, 90) * 500, date: new Date(), note: '' }).ok);
  } else {
    pengaturan.savePriceSettings({ rounding: pick(['mati', 'item', 'total']), direction: pick(['atas', 'terdekat']), defaultMode: pick(['sisa', 'semua']) });
    did('ganti pembulatan', true);
  }
}

function check(stepNo) {
  const [f, t] = wide();
  // 1. Setiap transaksi: angka saling cocok
  for (const x of qa('SELECT * FROM transactions')) {
    const items = qa('SELECT * FROM transaction_items WHERE transaction_id = ?', x.id);
    const sub = items.reduce((s, i) => s + i.final_price, 0);
    const hpp = items.reduce((s, i) => s + i.hpp, 0);
    if (sub !== x.subtotal) fail('subtotal ≠ jumlah barang', { n: x.number });
    if (x.total !== x.subtotal - x.extra_discount + x.total_rounding) fail('total ≠ subtotal − diskon ± pembulatan', { n: x.number });
    if (hpp !== x.total_hpp) fail('HPP transaksi ≠ jumlah HPP barang', { n: x.number });
    if (x.profit !== x.total - x.total_hpp) fail('keuntungan ≠ total − HPP', { n: x.number });
    if (x.payment_method === 'TUNAI' && x.change_amount !== x.cash_received - x.total) fail('kembalian salah', { n: x.number });
    if (items.some((i) => i.hpp < 0)) fail('HPP minus', { n: x.number });
    if (new Set(items.map((i) => i.product_id)).size !== items.length) fail('produk kembar dalam transaksi', { n: x.number });
    if (x.payment_method === 'HUTANG' && x.status === 'VALID') {
      const paid = q1("SELECT COALESCE(SUM(amount),0) s FROM debt_payments WHERE transaction_id = ? AND status = 'VALID'", x.id).s;
      const lunas = paid >= x.total;
      if ((x.payment_status === 'LUNAS') !== lunas) fail('status lunas salah', { n: x.number, paid, total: x.total, st: x.payment_status });
      if (lunas !== (x.paid_off_at !== null)) fail('tanggal lunas salah', { n: x.number });
      if (paid > x.total) fail('hutang dibayar melebihi total', { n: x.number, paid, total: x.total });
    }
  }
  // 2. Persediaan: stok = riwayat stok − penjualan sah; nilai "bersambung" dengan HPP dan penyesuaian
  for (const id of ids) {
    const p = q1('SELECT stock_qty s, inventory_value v FROM products WHERE id = ?', id);
    const adj = qa('SELECT * FROM stock_adjustments WHERE product_id = ?', id);
    const inQty = adj.filter((a) => a.status === 'VALID').reduce((s, a) => s + (a.direction === 'ADD' ? a.qty : -a.qty), 0);
    const sold = q1("SELECT COALESCE(SUM(i.qty),0) q, COALESCE(SUM(i.hpp),0) h FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id WHERE i.product_id = ? AND t.status = 'VALID'", id);
    if (p.s !== inQty - sold.q) fail('stok ≠ riwayat − terjual', { id, p: p.s, seharusnya: inQty - sold.q });
    if (p.v < 0) fail('nilai persediaan minus', { id, v: p.v, stok: p.s, stepNo });
    if (p.s === 0 && p.v !== 0) fail('stok 0 tetapi nilai persediaan masih ada', { id, v: p.v, stepNo });
    let value = 0;
    for (const a of adj) if (a.status === 'VALID' || a.reason === 'BARANG_MASUK') value += a.status === 'VALID' ? toRupiah(a.value_after) - toRupiah(a.value_before) : 0;
    const cancels = qa('SELECT * FROM purchase_cancellations WHERE product_id = ?', id);
    for (const c of cancels) value -= toRupiah(c.value_before - c.value_reversed) - toRupiah(c.value_after);
    if (toRupiah(p.v) !== value - sold.h) fail('nilai persediaan tidak bersambung', { id, nilai: toRupiah(p.v), seharusnya: value - sold.h, stepNo });
  }
  // 3. Laporan sekali jalan = jumlah laporan per hari
  const rep = report(f, t);
  const dayFrom = new Date(2026, 8, 1);
  let sales = 0;
  let net = 0;
  let prevClosing = null;
  for (let d = new Date(dayFrom); d.getTime() < clock + 86_400_000; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const r = report(d, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
    sales += r.summary.sales;
    net += r.profit.netProfit;
    const c = r.cash.accounts;
    if (prevClosing && (prevClosing.TUNAI !== c.TUNAI.opening || prevClosing.QRIS !== c.QRIS.opening)) fail('saldo akhir hari ≠ saldo awal besok', { d });
    prevClosing = { TUNAI: c.TUNAI.closing, QRIS: c.QRIS.closing };
  }
  if (sales !== rep.summary.sales) fail('penjualan periode ≠ jumlah per hari', { sales, rep: rep.summary.sales });
  if (net !== rep.profit.netProfit) fail('laba bersih periode ≠ jumlah per hari', { net, rep: rep.profit.netProfit });
  if (prevClosing.TUNAI !== rep.cash.accounts.TUNAI.closing || prevClosing.QRIS !== rep.cash.accounts.QRIS.closing) fail('saldo kas akhir tidak cocok', {});
  // 4. Uang masuk dihitung ulang langsung dari tabel = Laporan (ringkasan per jam & trigger)
  const direct = { TUNAI: 0, QRIS: 0 };
  for (const x of qa("SELECT * FROM transactions WHERE status = 'VALID' AND payment_method <> 'HUTANG'")) direct[x.payment_method] += x.total;
  for (const p of qa("SELECT p.* FROM debt_payments p JOIN transactions x ON x.id = p.transaction_id WHERE p.status = 'VALID' AND x.status = 'VALID'")) direct[p.method] += p.amount;
  const entries = qa("SELECT * FROM cash_entries WHERE status = 'VALID'");
  const inBy = (a) => direct[a] + entries.filter((e) => (e.kind === 'PEMASUKAN' && e.account === a) || (e.kind === 'PINDAH' && e.to_account === a)).reduce((s, e) => s + e.amount, 0);
  for (const a of ['TUNAI', 'QRIS']) if (rep.cash.accounts[a].in !== inBy(a)) fail('uang masuk Laporan ≠ tabel', { a, rep: rep.cash.accounts[a].in, tabel: inBy(a) });
  // 5. Piutang Laporan = total daftar Hutang
  const owed = hutang.listDebts().reduce((s, d) => s + d.remaining, 0);
  if (owed !== rep.cash.receivable) fail('piutang Laporan ≠ daftar Hutang', { owed, rep: rep.cash.receivable });
  for (const c of custs) {
    const one = hutang.listDebts().find((d) => d.customerId === c)?.remaining ?? 0;
    if (transaksi.customerDebt(c) !== one) fail('hutang pelanggan berbeda antarhalaman', { c });
  }
  // 6. Neraca: kas + piutang + persediaan berubah sebesar laba (uang pribadi & stok awal diperhitungkan)
  const stockNow = ids.reduce((s, id) => s + toRupiah(q1('SELECT inventory_value v FROM products WHERE id = ?', id).v), 0);
  const stockStart = qa("SELECT value_after FROM stock_adjustments WHERE reason = 'STOK_AWAL'").reduce((s, a) => s + toRupiah(a.value_after), 0);
  const personal = entries.filter((e) => e.kind === 'PENGELUARAN' && e.category === 'PRIBADI').reduce((s, e) => s + e.amount, 0);
  const assets = rep.cash.accounts.TUNAI.closing + rep.cash.accounts.QRIS.closing + rep.cash.receivable + stockNow - stockStart;
  if (assets !== rep.profit.netProfit - personal) fail('neraca tidak seimbang', { selisih: assets - (rep.profit.netProfit - personal), stepNo });
  // 7. Loyalitas: pembelian semua pelanggan + tanpa nama = penjualan Laporan
  const period = { start: '2026-09-01', end: '2030-12-31' };
  const m = domLoyal.customerMetrics(loyalitas.loyaltyTransactions(period), period, pelanggan.listCustomers(), loyalitas.debtsByCustomer());
  if (m.reduce((s, x) => s + x.purchases, 0) !== rep.summary.sales) fail('pembelian Loyalitas ≠ penjualan Laporan', {});
  if (m.reduce((s, x) => s + x.profit + x.pendingProfit, 0) !== rep.summary.grossProfit) fail('keuntungan Loyalitas ≠ laba kotor', {});
}

for (let i = 1; i <= STEPS; i++) {
  try {
    step();
  } catch (e) {
    fail(`kesalahan tak tertangani: ${String(e.message).slice(0, 120)}`, { i });
  }
  if (i % 150 === 0 || i === STEPS) check(i);
}
console.log(`benih ${process.argv[2] ?? 1}: ${STEPS} kejadian`, JSON.stringify(counts));
console.log(fails.size ? [...fails].map(([k, v]) => `  ${v}× ${k}`).join('\n') : '  semua cocok');
process.exit(fails.size ? 1 : 0);
