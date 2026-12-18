/**
 * Alat pratinjau (bukan bagian aplikasi): transaksi contoh untuk mencoba Riwayat Transaksi (T-12) tanpa harus berjualan
 * satu per satu. Dibuat lewat jalur simpan yang sama dengan [Simpan Transaksi] (`recordSale`, waktu lampau), jadi stok,
 * Nilai Persediaan, HPP, dan nomor TRX tetap benar; satu contoh dibatalkan lewat `cancelSale` (stok kembali).
 * Satu file untuk HP dan web: `@/db/transaksi`, `@/db/produk`, `@/db/pelanggan` otomatis memakai versi `.web` di browser.
 */
import { cartTotals, type CartDraft } from '@/domain/keranjang';
import { quickCash } from '@/domain/pembayaran';
import { cartSaleLines } from '@/domain/simpan-transaksi';
import { addCustomer, listCustomers } from '@/db/pelanggan';
import { loadPriceSettings } from '@/db/pengaturan';
import { getProduct, listProducts } from '@/db/produk';
import { cancelSale, recordSale, type SalePayment } from '@/db/transaksi';

/** Pelanggan contoh (tiga "Budi" seperti contoh pencarian §2.4). Bukan data aplikasi sungguhan. */
const EXAMPLE_CUSTOMERS = ['Budi Santoso', 'Budi Santoso (RT 03)', 'Budi Rahman', 'Siti Aminah', 'Ahmad Fauzi', 'Dewi Lestari', 'Rina Wati', 'Slamet Riyadi'];

/** Tambah pelanggan contoh yang belum ada; jumlah yang benar-benar ditambahkan. */
export function seedExampleCustomers(): number {
  return EXAMPLE_CUSTOMERS.filter((name) => addCustomer(name).ok).length;
}

type Pay = 'tunai' | 'qris' | 'hutang' | 'hutang-dp';
/** Rencana contoh: [hari ke belakang (0 = hari ini), menit sebelum sekarang / jam:menit, jumlah item, cara bayar, pelanggan?, batal?] */
const PLAN: { day: number; at: number | [number, number]; items: number; pay: Pay; customer?: string; cancel?: boolean }[] = [
  { day: 0, at: 15, items: 2, pay: 'tunai' },
  { day: 0, at: 70, items: 3, pay: 'tunai', customer: 'Siti Aminah' },
  { day: 0, at: 150, items: 1, pay: 'qris' },
  { day: 0, at: 200, items: 2, pay: 'hutang-dp', customer: 'Budi Rahman' },
  { day: 1, at: [10, 5], items: 2, pay: 'tunai' },
  { day: 1, at: [13, 30], items: 1, pay: 'hutang', customer: 'Dewi Lestari' },
  { day: 1, at: [19, 45], items: 2, pay: 'tunai', cancel: true },
  { day: 3, at: [9, 20], items: 3, pay: 'tunai', customer: 'Ahmad Fauzi' },
  { day: 3, at: [16, 10], items: 1, pay: 'tunai' },
  { day: 10, at: [11, 0], items: 2, pay: 'tunai' },
];

/** Buat transaksi contoh dari produk yang masih punya stok; hasil = banyak transaksi yang tersimpan (0 bila produk kosong). */
export function seedExampleSales(now = new Date()): number {
  const products = listProducts().filter((p) => p.stock > 0);
  if (!products.length) return 0;
  seedExampleCustomers();
  const customers = listCustomers();
  const settings = loadPriceSettings();
  let saved = 0;
  PLAN.forEach((plan, n) => {
    const when = typeof plan.at === 'number' ? new Date(now.getTime() - plan.at * 60000) : new Date(now.getFullYear(), now.getMonth(), now.getDate() - plan.day, plan.at[0], plan.at[1]);
    if (typeof plan.at === 'number' && plan.day) when.setDate(when.getDate() - plan.day);
    // Transaksi "hari ini" yang dihitung mundur dari sekarang bisa jatuh ke kemarin bila diisi lewat tengah malam (mis.
    // pukul 00.08 dikurangi 15 menit = kemarin). Bila begitu, transaksi diletakkan di antara pukul 00.00 dan sekarang,
    // urutannya tetap (yang lebih "mundur" lebih awal), supaya Laporan/Riwayat Hari Ini tetap berisi.
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (plan.day === 0 && typeof plan.at === 'number' && when < startOfToday) {
      when.setTime(startOfToday.getTime() + Math.floor((now.getTime() - startOfToday.getTime()) * (1 - plan.at / 240)));
    }
    // Produk bergiliran supaya stok tidak habis di satu produk; berat ¼ kg, pcs 1–2
    const picked = Array.from({ length: Math.min(plan.items, products.length) }, (_, i) => products[(n * 2 + i) % products.length]);
    const cart: CartDraft = {
      items: [...new Map(picked.map((p) => [p.id, { productId: p.id, qty: p.unit === 'kg' ? 250 : 1 + (n % 2), mode: settings.defaultMode }])).values()],
      updatedAt: when.toISOString(),
      customerId: plan.customer ? customers.find((c) => c.name === plan.customer)?.id : undefined,
    };
    const sale = cartSaleLines(cart, getProduct);
    if (!sale) return;
    const total = cartTotals(sale.lines, settings).total;
    // Tunai dibayar dengan nominal wajar (tombol cepat pertama), sehingga kembaliannya masuk akal
    const pay: SalePayment =
      plan.pay === 'qris'
        ? { method: 'QRIS' }
        : plan.pay === 'tunai'
          ? { method: 'TUNAI', received: quickCash(total)[0] ?? total }
          : { method: 'HUTANG', paidNow: plan.pay === 'hutang-dp' ? Math.floor(total / 2000) * 1000 : 0, paidWith: 'TUNAI' };
    const r = recordSale(cart, pay, when);
    if (!r.ok) return;
    saved++;
    if (plan.cancel) cancelSale(r.id, 'Contoh: salah input');
  });
  return saved;
}
