/**
 * Alat pratinjau (bukan bagian aplikasi): data "toko ramai selama 1 tahun" untuk uji kinerja dengan data sangat banyak
 * (pemilik 01/12/2026, Log Q-439: "jangan sampe performa aplikasi menjadi lambat/turun performanya dengan sangat tajam").
 *
 * Semua data dibuat lewat jalur yang sama dengan tombol aslinya (Simpan Transaksi, batal, bayar hutang, belanja → masuk
 * stok, pesanan, catatan kas, periode loyalitas), jadi stok, Nilai Persediaan, HPP, laba, sisa hutang, dan nomor TRX/PSN
 * dihitung oleh kode aplikasi sendiri dan saling cocok. Produk (dan fotonya) sudah ada sebelumnya
 * (`tools/uji/data-uji-kinerja.py`).
 *
 * Tanggal: fungsi data memakai "sekarang" dari jam HP, jadi selama satu langkah dijalankan jam dipinjam (`Date` diganti
 * sementara dengan jam simulasi) supaya setiap catatan bertanggal hari kejadiannya. Jam asli dikembalikan sebelum layar
 * digambar lagi (setiap hari simulasi diselingi jeda ke layar), jadi tampilan aplikasi tidak ikut terpengaruh.
 */
import { EXPENSE_CATEGORIES } from '@/domain/catatan-kas';
import { cartTotals, formatQty, type CartDraft } from '@/domain/keranjang';
import { quickCash } from '@/domain/pembayaran';
import { nextOrderNumber, orderNumberPrefix } from '@/domain/pesanan';
import { cartSaleLines } from '@/domain/simpan-transaksi';
import { activeSessions, addToPlan, finishShopping, listPlan, startShopping, stockAllFromHistory, updateShoppingItem } from '@/db/belanja';
import { addCashEntry } from '@/db/catatan-kas';
import { payDebt } from '@/db/hutang';
import { createPeriod } from '@/db/loyalitas';
import { addCustomer, listCustomers } from '@/db/pelanggan';
import { loadPriceSettings } from '@/db/pengaturan';
import { cancelOrder, orderNumbersWithPrefix, saveOrder } from '@/db/pesanan';
import { getProduct, listProducts } from '@/db/produk';
import { cancelSale, recordSale, type SalePayment } from '@/db/transaksi';
import * as Crypto from 'expo-crypto';

export interface BusyStoreProgress {
  day: number;
  days: number;
  sales: number;
}

const FIRST_NAMES = ['Budi', 'Siti', 'Ahmad', 'Dewi', 'Rina', 'Slamet', 'Agus', 'Sri', 'Joko', 'Wati', 'Eko', 'Yanti', 'Hendra', 'Nur', 'Bambang', 'Lina', 'Dedi', 'Fitri', 'Rudi', 'Ani'];
const LAST_NAMES = ['Santoso', 'Aminah', 'Fauzi', 'Lestari', 'Wati', 'Riyadi', 'Saputra', 'Rahayu', 'Hidayat', 'Kusuma'];
const PLACES = ['Pasar Induk', 'Toko Grosir Jaya', 'Agen Sembako Makmur', 'Sales Kanvas'];

/** Acak dengan benih tetap (mulberry32): data yang sama setiap kali dibuat, supaya hasil ukur bisa dibandingkan. */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Jalankan `action` seolah-olah jam HP menunjukkan `at`. `new Date()` dan `Date.now()` memberi jam simulasi; `new Date(x)`
 * dengan nilai tetap berjalan seperti biasa. Proxy, bukan kelas turunan, supaya `instanceof Date` tetap benar.
 */
function atTime<T>(at: Date, action: () => T): T {
  const RealDate = globalThis.Date;
  const clock = at.getTime();
  const ClockDate = new Proxy(RealDate, {
    construct: (target, args: unknown[]) => (args.length ? Reflect.construct(target, args) : new target(clock)),
    get: (target, prop, receiver) => (prop === 'now' ? () => clock : Reflect.get(target, prop, receiver)),
  });
  globalThis.Date = ClockDate;
  try {
    return action();
  } finally {
    globalThis.Date = RealDate;
  }
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Isi data operasi toko `days` hari ke belakang sampai hari ini (bawaan 365 hari, ±125 penjualan/hari). `onProgress`
 * dipanggil setiap hari simulasi selesai. Hasil = banyak penjualan yang tersimpan.
 */
export async function seedBusyStoreYear(onProgress: (p: BusyStoreProgress) => void, days = 365): Promise<number> {
  const random = seededRandom(20261201);
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const settings = loadPriceSettings();
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);

  // Pelanggan tetap (200): sebagian pelanggan berhutang dan memesan lewat WhatsApp
  atTime(start, () => {
    for (let i = 0; listCustomers().length < 200 && i < 400; i++) {
      const name = `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[Math.floor(i / FIRST_NAMES.length) % LAST_NAMES.length]}${i >= 200 ? ` ${i}` : ''}`;
      addCustomer(name, i % 3 === 0 ? `08${String(1200000000 + i * 7919).slice(0, 10)}` : '');
    }
  });
  const customers = listCustomers();

  // Produk dan stok simulasi. Produk laris (sepertiga pertama) dibeli lebih sering, seperti toko sungguhan
  const products = listProducts();
  if (!products.length) return 0;
  const stock = new Map(products.map((p) => [p.id, p.stock]));
  const popular = products.slice(0, Math.ceil(products.length / 3));
  const qtyFor = (unit: 'pcs' | 'kg') => (unit === 'kg' ? (1 + Math.floor(random() * 4)) * 250 : 1 + Math.floor(random() * (random() < 0.8 ? 2 : 5)));
  const openDebts: { id: string; remaining: number; since: number }[] = [];
  const openOrders: { id: string; cart: CartDraft; day: number }[] = [];
  let saved = 0;

  const makeCart = (customerId?: string): CartDraft | null => {
    const count = 1 + Math.floor(random() * (random() < 0.7 ? 3 : 6));
    const items = new Map<string, CartDraft['items'][number]>();
    for (let tries = 0; items.size < count && tries < count * 4; tries++) {
      const p = random() < 0.7 ? pick(popular) : pick(products);
      const qty = qtyFor(p.unit);
      if ((stock.get(p.id) ?? 0) < qty || items.has(p.id)) continue;
      items.set(p.id, { productId: p.id, qty, mode: settings.defaultMode });
    }
    return items.size ? { items: [...items.values()], updatedAt: new Date().toISOString(), customerId } : null;
  };
  const takeStock = (cart: CartDraft, sign: 1 | -1) => cart.items.forEach((i) => stock.set(i.productId, (stock.get(i.productId) ?? 0) - sign * i.qty));

  for (let d = 0; d <= days; d++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d);
    const at = (hour: number, minute: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, Math.floor(random() * 60));
    const isLastDay = d === days;
    // Hari ini hanya sampai jam sekarang, supaya tidak ada transaksi "di masa depan"
    const latestMinute = isLastDay ? today.getHours() * 60 + today.getMinutes() - 1 : 21 * 60;

    // Periode loyalitas per bulan, dibuat di awal bulan
    if (date.getDate() === 1 || d === 0) {
      const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
      atTime(at(7, 0), () => createPeriod(`Periode ${date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}`, dayKey(date), dayKey(end)));
    }

    // Belanja stok tiap 3 hari pukul 08.00: produk yang stoknya di bawah ±2× minimum dibeli lewat Rencana → Mulai Belanja
    // → Selesaikan → Masukkan ke stok (jalur yang sama dengan menu Rencana Belanja)
    if (d % 3 === 0) {
      atTime(at(8, 0), () => {
        const low = products.filter((p) => (stock.get(p.id) ?? 0) < Math.max(p.minStock * 2, p.unit === 'kg' ? 10000 : 24));
        if (!low.length) return;
        const target = (p: (typeof products)[number]) => (p.unit === 'kg' ? 25000 : 48);
        addToPlan(low.map((p) => ({ productId: p.id, target: target(p), estimatedPrice: null })), { allowBought: true });
        const planIds = listPlan().filter((i) => low.some((p) => p.id === i.productId)).map((i) => i.id);
        const started = startShopping({ planIds, place: pick(PLACES) });
        if (!started.ok) return;
        const session = activeSessions().find((s) => s.id === started.sessionId);
        for (const item of session?.items ?? []) {
          const product = getProduct(item.productId);
          if (!product) continue;
          // Harga beli ±85% harga jual (per pcs / per kg)
          const cost = product.unit === 'kg' ? Math.round((item.target * product.price * 0.85) / 1000) : item.target * Math.round(product.price * 0.85);
          updateShoppingItem(item.id, { got: item.target, gotManual: false, cost, costManual: true });
        }
        finishShopping(started.sessionId, random() < 0.8 ? 'TUNAI' : 'QRIS');
        const itemIds = (session?.items ?? []).map((i) => i.id);
        if (stockAllFromHistory(itemIds).ok) for (const item of session?.items ?? []) stock.set(item.productId, (stock.get(item.productId) ?? 0) + item.target);
      });
    }

    // Penjualan: ±110 di hari biasa, ±150 di akhir pekan, tersebar pukul 06.30–21.00
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const count = Math.round((weekend ? 150 : 110) * (0.85 + random() * 0.3));
    const minutes = Array.from({ length: count }, () => 390 + Math.floor(random() * (21 * 60 - 390))).sort((a, b) => a - b).filter((m) => m <= latestMinute);
    for (const minute of minutes) {
      const when = at(Math.floor(minute / 60), minute % 60);
      const roll = random();
      const isDebt = roll > 0.9;
      const customer = isDebt || roll < 0.08 ? pick(customers) : undefined;
      const cart = makeCart(customer?.id);
      if (!cart) continue;
      const sale = cartSaleLines(cart, getProduct);
      if (!sale) continue;
      const total = cartTotals(sale.lines, settings, 0).total;
      const pay: SalePayment = isDebt
        ? { method: 'HUTANG', paidNow: random() < 0.3 ? Math.floor(total / 2000) * 1000 : 0, paidWith: 'TUNAI' }
        : roll > 0.75
          ? { method: 'QRIS' }
          : { method: 'TUNAI', received: quickCash(total)[0] ?? total };
      const result = atTime(when, () => recordSale(cart, pay, when));
      if (!result.ok) continue;
      saved++;
      takeStock(cart, 1);
      if (isDebt && result.remaining > 0) openDebts.push({ id: result.id, remaining: result.remaining, since: d });
      // ±1% dibatalkan beberapa menit kemudian (salah input): stok kembali
      else if (random() < 0.01) {
        if (atTime(new Date(when.getTime() + 5 * 60000), () => cancelSale(result.id, 'Salah input'))) takeStock(cart, -1);
      }
    }

    // Bayar hutang: hutang yang sudah ±3 hari dicicil / dilunasi; ±15% hutang dibiarkan menunggak
    atTime(at(17, 30), () => {
      for (let i = openDebts.length - 1; i >= 0; i--) {
        const debt = openDebts[i];
        if (d - debt.since < 3 || random() > 0.25) continue;
        if (random() < 0.15 && d - debt.since < 60) continue;
        const amount = random() < 0.7 ? debt.remaining : Math.max(1000, Math.floor(debt.remaining / 2000) * 1000);
        const paid = payDebt(debt.id, Math.min(amount, debt.remaining), random() < 0.8 ? 'TUNAI' : 'QRIS');
        if (!paid.ok || paid.paidOff) openDebts.splice(i, 1);
        else debt.remaining = paid.remaining;
      }
    });

    // Pesanan WhatsApp: 1–2 per hari; dibayar keesokan harinya (±85%), sebagian dibatalkan, yang terbaru masih menunggu
    for (let n = 0; n < 1 + Math.floor(random() * 2); n++) {
      const when = at(9 + Math.floor(random() * 8), Math.floor(random() * 60));
      if (when.getTime() > today.getTime()) continue;
      const customer = pick(customers);
      const cart = makeCart(customer.id);
      const sale = cart && cartSaleLines(cart, getProduct);
      if (!cart || !sale) continue;
      const totals = cartTotals(sale.lines, settings, 0);
      const id = Crypto.randomUUID();
      atTime(when, () =>
        saveOrder({
          id,
          number: nextOrderNumber(when, orderNumbersWithPrefix(orderNumberPrefix(when))),
          createdAt: when.toISOString(),
          customerId: customer.id,
          customerName: customer.name,
          items: cart.items,
          lines: sale.lines.map((l, i) => ({ name: l.product.name, qtyText: formatQty(l.product, l.item.qty), amount: totals.prices[i].final })),
          total: totals.total,
        }),
      );
      openOrders.push({ id, cart, day: d });
    }
    for (let i = openOrders.length - 1; i >= 0; i--) {
      const order = openOrders[i];
      if (order.day >= d) continue;
      const when = at(10, Math.floor(random() * 60));
      openOrders.splice(i, 1);
      if (random() < 0.1) {
        atTime(when, () => cancelOrder(order.id));
        continue;
      }
      const result = atTime(when, () => recordSale(order.cart, { method: 'TUNAI', received: 1_000_000 }, when, order.id));
      if (result.ok) {
        saved++;
        takeStock(order.cart, 1);
      }
    }

    // Catatan kas: pengeluaran operasional kecil hampir setiap hari
    if (random() < 0.8 && 20 * 60 <= latestMinute) {
      const category = pick(EXPENSE_CATEGORIES);
      atTime(at(20, 0), () =>
        addCashEntry({ kind: 'PENGELUARAN', category: category.key, amount: (5 + Math.floor(random() * 95)) * 1000, date: at(20, 0), note: category.key === 'LAINNYA' ? 'Plastik kresek' : '', account: 'TUNAI' }),
      );
    }

    onProgress({ day: d + 1, days: days + 1, sales: saved });
    // Jeda ke layar setiap hari simulasi, supaya angka kemajuan tergambar dan aplikasi tidak dianggap macet oleh Android
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  // Rencana Belanja yang masih berisi di akhir (seperti toko sungguhan)
  const later = products.filter((p) => (stock.get(p.id) ?? 0) < p.minStock * 3).slice(0, 20);
  if (later.length) addToPlan(later.map((p) => ({ productId: p.id, target: p.unit === 'kg' ? 10000 : 24, estimatedPrice: null })), { allowBought: true });
  return saved;
}
