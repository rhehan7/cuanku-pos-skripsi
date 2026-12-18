/**
 * Pengaturan Harga (Fitur 1 §1.5, rumus spesifikasi E.2–E.3): harga paket produk, dua cara hitung harga untuk jumlah
 * beli tertentu, pembulatan, pemeriksaan isian paket, dan peringatan harga paket yang urutan harga per satuannya janggal.
 * Murni tanpa UI dan database. Jumlah: pcs, atau gram untuk produk berat. Harga dasar (Harga Jual): per pcs / per kg.
 */
import { formatAngka, formatBerat } from './jumlah';
import type { ProductUnit } from './produk';
import { formatRupiah } from './rupiah';

/** Satu harga paket: ukuran (pcs / gram) dan harganya (Rupiah). */
export interface PricePackage {
  size: number;
  price: number;
}

/** Cara hitung: Sisa harga eceran (Model B, bawaan toko saat ini) atau Grosir untuk semua (Model A). */
export type CalcMode = 'sisa' | 'semua';
/** Nama cara hitung di layar (template pemilik 02/11/2026, Log Q-68; "Harga paket + sisanya eceran" Log Q-71). */
export const CALC_MODE_NAME: Record<CalcMode, string> = { sisa: 'Harga paket + sisanya eceran', semua: 'Harga paket (grosir) untuk seluruh jumlah beli' };
export type RoundingMode = 'mati' | 'item' | 'total';
export type RoundingDirection = 'atas' | 'terdekat';

export interface PriceSettings {
  rounding: RoundingMode;
  direction: RoundingDirection;
  /** Cara hitung bawaan toko (Pengaturan Toko → Cara Hitung Harga Grosir). */
  defaultMode: CalcMode;
}

/**
 * Bawaan spesifikasi: pembulatan Per item, arah Ke atas, cara hitung Sisa harga eceran. Dipakai sampai pemilik mengubahnya
 * di Pengaturan Toko (tersimpan di HP, `db/pengaturan.ts`, Log Q-100).
 */
export const DEFAULT_PRICE_SETTINGS: PriceSettings = { rounding: 'item', direction: 'atas', defaultMode: 'sisa' };

/**
 * Pembulatan berdasarkan tiga digit terakhir (E.3). Ke atas: 001–499 → 500, 501–999 → ribuan berikutnya. Ke terdekat:
 * 001–249 → turun ke 000, 250–749 → 500, 750–999 → ribuan berikutnya. 000 dan 500 tetap.
 */
export function roundPrice(amount: number, direction: RoundingDirection): number {
  const rest = amount % 1000;
  const base = amount - rest;
  if (rest === 0 || rest === 500) return amount;
  if (direction === 'atas') return rest < 500 ? base + 500 : base + 1000;
  if (rest < 250) return base;
  if (rest < 750) return base + 500;
  return base + 1000;
}

/** Paket diurutkan dari ukuran terkecil (rumus memakai urutan ini). */
const bySize = (pkgs: readonly PricePackage[]) => [...pkgs].sort((a, b) => a.size - b.size);

/** "paket 10 pcs" → "Paket 10 pcs" untuk awal kalimat. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Ukuran 1 kg dalam gram: untuk produk berat, harganya selalu Harga Jual per kg. */
export const BASE_PACKAGE_GRAM = 1000;


/**
 * Paket yang dipakai rumus (pemilik 02/11/2026, Log Q-64): produk berat memakai Harga Jual per kg sebagai harga paket 1 kg,
 * jadi beli 1 kg tetap Rp Harga Jual walaupun paket 1 kg tidak ditulis, dan 1 kg ikut jadi patokan/batas. Paket 1 kg yang
 * tersimpan dari data lama diganti Harga Jual. Produk pcs tidak berubah: 1 pcs sudah = harga eceran (Harga Jual).
 */
export function withBasePackage(unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[]): PricePackage[] {
  if (unit === 'pcs' || basePrice <= 0) return bySize(pkgs);
  return bySize([...pkgs.filter((pricePackage) => pricePackage.size !== BASE_PACKAGE_GRAM), { size: BASE_PACKAGE_GRAM, price: basePrice }]);
}

/**
 * Harga eceran per pcs / per gram (E.2 Notasi) untuk sisa di luar paket: pcs = harga dasar per pcs; berat = tarif paket
 * terkecil yang di bawah 1 kg (harga ÷ ukuran), atau harga dasar per kg ÷ 1000 bila tidak ada paket di bawah 1 kg.
 * `basis` = paket yang jadi patokan eceran (null = harga dasar). Tarif bisa pecahan; hasil kali dibulatkan ke rupiah.
 */
export function retailRate(unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[]): { rate: number; basis: PricePackage | null } {
  if (unit === 'pcs') return { rate: basePrice, basis: null };
  const smallest = bySize(pkgs)[0];
  if (smallest && smallest.size < 1000) return { rate: smallest.price / smallest.size, basis: smallest };
  return { rate: basePrice / 1000, basis: null };
}

/** Rincian hitungan untuk ditampilkan (Coba Hitung Harga) dan diuji. */
export interface CalcResult {
  mode: CalcMode;
  /** Sisa harga eceran: paket yang dipakai (paling besar dulu) dan berapa kali. */
  packages: { pkg: PricePackage; count: number }[];
  /** Bagian yang dihitung dengan harga eceran (Sisa), atau seluruh jumlah bila di bawah paket terkecil. */
  retail: { qty: number; amount: number; basis: PricePackage | null } | null;
  /** Grosir untuk semua: paket patokan tarifnya (jumlah × harga paket ÷ ukuran). */
  wholesale: { qty: number; basis: PricePackage; amount: number } | null;
  /** Total sebelum batas paket berikutnya dan pembulatan. */
  raw: number;
  /** Jumlah beli (pcs / gram). */
  qty: number;
  /**
   * Batas yang kena, urut dari dalam ke luar: `qty` (seluruh jumlah beli, atau sisa setelah paket yang lebih besar diambil)
   * tidak boleh lebih mahal dari paket berikutnya `pkg`; `saving` = selisih yang dipotong.
   */
  caps: { qty: number; pkg: PricePackage; saving: number }[];
  /** Total setelah batas, sebelum pembulatan. */
  beforeRounding: number;
  /** Harga yang dibayar pembeli (sudah dibulatkan bila mode pembulatan Per item). */
  total: number;
}

/**
 * Harga untuk jumlah beli `qty` (pcs / gram) dengan satu cara hitung (E.2), lalu dibatasi harga paket berikutnya dan
 * dibulatkan (mode Per item). qty ≤ 0 → total 0.
 */
export function calcPrice(mode: CalcMode, unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[], qty: number, settings: PriceSettings = DEFAULT_PRICE_SETTINGS): CalcResult {
  const sorted = withBasePackage(unit, basePrice, pkgs);
  const { rate, basis } = retailRate(unit, basePrice, sorted);
  const result: CalcResult = { mode, qty, packages: [], retail: null, wholesale: null, raw: 0, caps: [], beforeRounding: 0, total: 0 };
  if (qty <= 0) return result;
  // Batas (E.2): harga `amount` untuk jumlah `q` tidak boleh lebih mahal dari paket terkecil yang lebih besar dari q
  const capAt = (atQty: number, amount: number) => {
    const next = sorted.find((pricePackage) => pricePackage.size > atQty);
    if (!next || amount <= next.price) return amount;
    result.caps.push({ qty: atQty, pkg: next, saving: amount - next.price });
    return next.price;
  };

  if (mode === 'sisa') {
    // Ambil paket terbesar yang muat, ulangi sampai sisa lebih kecil dari paket terkecil; sisanya harga eceran
    const taken: PricePackage[] = [];
    let rest = qty;
    for (const pkg of [...sorted].reverse()) {
      const count = Math.floor(rest / pkg.size);
      if (count > 0) {
        result.packages.push({ pkg, count });
        for (let i = 0; i < count; i++) taken.push(pkg);
        rest -= count * pkg.size;
      }
    }
    const retailAmount = Math.round(rest * rate);
    if (rest > 0) result.retail = { qty: rest, amount: retailAmount, basis };
    result.raw = result.packages.reduce((total, pricePackage) => total + pricePackage.count * pricePackage.pkg.price, 0) + retailAmount;
    /*
     * Batas berlaku juga untuk setiap sisa, bukan hanya seluruh jumlah (temuan simulasi 02/11/2026, Log Q-66): tanpa ini
     * 99 pcs Kopi = 50 + 4 × 10 + 9 eceran = Rp175.000, lebih mahal dari 100 pcs (2 × 50 = Rp170.000), karena sisa 49 pcs
     * (Rp90.000) lebih mahal dari paket 50 pcs (Rp85.000). Dihitung dari bagian terakhir (eceran) mundur ke paket pertama;
     * di setiap titik, harga sisa sampai titik itu dibatasi paket berikutnya; titik terakhir = seluruh jumlah beli.
     */
    let tailQty = rest;
    let tailAmount = rest > 0 ? capAt(rest, retailAmount) : 0;
    for (let i = taken.length - 1; i >= 0; i--) {
      tailQty += taken[i].size;
      tailAmount = capAt(tailQty, tailAmount + taken[i].price);
    }
    result.beforeRounding = tailAmount;
  } else {
    // Paket terbesar yang ukurannya ≤ jumlah beli jadi patokan tarif; di bawah paket terkecil (atau tanpa paket) = eceran
    const fit = [...sorted].reverse().find((pricePackage) => pricePackage.size <= qty);
    if (fit) {
      const amount = Math.round((qty * fit.price) / fit.size);
      result.wholesale = { qty, basis: fit, amount };
      result.raw = amount;
    } else {
      const amount = Math.round(qty * rate);
      result.retail = { qty, amount, basis };
      result.raw = amount;
    }
    // Batas: total tidak boleh lebih mahal dari harga paket berikutnya yang lebih besar dari jumlah beli
    result.beforeRounding = capAt(qty, result.raw);
  }

  result.total = settings.rounding === 'item' ? roundPrice(result.beforeRounding, settings.direction) : result.beforeRounding;
  return result;
}

/** Satu baris paket di form (P-05): ukuran / harga null = belum diisi. */
export interface PackageDraft {
  size: number | null;
  price: number | null;
}

export interface PackageErrors {
  size?: string;
  price?: string;
}

/** Pesan per paket yang belum benar ("jangan pernah diam": menyebut apa yang harus dilakukan). Indeks sama dengan input. */
export function validatePackages(unit: ProductUnit, drafts: readonly PackageDraft[]): PackageErrors[] {
  const seen = new Set<number>();
  return drafts.map((draft) => {
    const errors: PackageErrors = {};
    if (!draft.size) errors.size = 'Isi ukuran paket.';
    // Harga 1 pcs sudah Harga Jual; paket pcs paling sedikit 2 pcs
    else if (unit === 'pcs' && draft.size < 2) errors.size = 'Paket paling sedikit 2 pcs. 1 pcs sudah memakai Harga Jual.';
    // Harga 1 kg produk berat sudah Harga Jual (kartu terkunci di atas daftar paket)
    else if (unit !== 'pcs' && draft.size === BASE_PACKAGE_GRAM) errors.size = '1 kg sudah memakai Harga Jual. Ubah ukurannya atau hapus paket ini.';
    else if (seen.has(draft.size)) errors.size = 'Ukuran ini sudah ada di paket lain. Ubah ukurannya atau hapus salah satu.';
    if (draft.size) seen.add(draft.size);
    if (!draft.price) errors.price = 'Isi harga paket.';
    return errors;
  });
}

/** Paket yang sudah lengkap (ukuran dan harga terisi, ukuran pertama yang unik), urut dari terkecil. */
export function completePackages(unit: ProductUnit, drafts: readonly PackageDraft[]): PricePackage[] {
  const errors = validatePackages(unit, drafts);
  return bySize(drafts.filter((_, i) => !errors[i].size && !errors[i].price).map((draft) => ({ size: draft.size as number, price: draft.price as number })));
}

/** Ukuran untuk dibaca user (nama paket, peringatan): pcs "13 pcs"; berat "1¼ kg" / "2 kg" bila pas ¼ kg, selain itu gram ("600 gram"). */
function qtyText(unit: ProductUnit, qty: number): string {
  if (unit === 'pcs') return `${formatAngka(qty)} pcs`;
  if (qty % 250 !== 0) return `${formatAngka(qty)} gram`;
  return formatBerat(qty);
}

/** Potongan teks pesan; `strong` = dicetak tebal (pemilik 02/11/2026, Log Q-72). */
export interface TextPart {
  text: string;
  strong?: boolean;
}

/** Pesan berbagian tebal: kalimat pembuka, lalu poin (kosong = pesannya satu kalimat). */
export interface RichMessage {
  lead: TextPart[];
  items: TextPart[][];
}

/** Peringatan satu paket: pesan untuk kartu paketnya (`card`, menyebut "paket … ini") dan untuk dialog simpan (`list`). */
export interface PackageWarning {
  pkg: PricePackage;
  card: RichMessage;
  list: RichMessage;
}

/**
 * Peringatan harga paket (§1.5; diperiksa langsung saat paket diisi, pemilik 02/11/2026, Log Q-65/Q-67). Aturannya satu:
 * **makin besar ukurannya, makin murah harga per pcs / per kg**, dibandingkan dengan semua harga yang dipakai rumus:
 * Harga Jual (pcs: harga 1 pcs; berat: harga 1 kg) dan setiap paket. Yang sama murahnya juga diperingatkan (pemilik
 * 02/11/2026: mis. 5 kg Rp152.500 = 5 × Harga Jual, mungkin salah hitung), begitu pula paket kecil yang lebih murah per kg
 * dari paket besar (mis. ¼ kg Rp7.500 = Rp30.000/kg, padahal Harga Jual Rp30.500/kg). Boleh tetap disimpan.
 *
 * Bila urutannya kacau, yang ditandai hanya harga yang paling sedikit supaya urutannya benar (satu salah ketik = satu
 * peringatan, bukan peringatan di setiap kartu): dicari urutan terpanjang yang harga per satuannya turun, dengan Harga Jual
 * selalu dipertahankan (terkunci, diubah di form produk); bila sama panjang, paket yang lebih besar yang ditandai. Setiap
 * paket yang ditandai dibandingkan dengan harga terdekat ukurannya yang bertentangan dengannya.
 */
export function packageWarnings(unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[]): PackageWarning[] {
  if (basePrice <= 0) return [];
  // Harga Jual ikut dibandingkan sebagai "paket" 1 pcs / 1 kg
  const base: PricePackage = { size: unit === 'pcs' ? 1 : BASE_PACKAGE_GRAM, price: basePrice };
  const items = unit === 'pcs' ? bySize([base, ...pkgs.filter((pricePackage) => pricePackage.size > 1)]) : withBasePackage(unit, basePrice, pkgs);
  const isBase = (pricePackage: PricePackage) => pricePackage.size === base.size;
  // a lebih mahal per satuan dari b? Dibandingkan sebagai pecahan (harga × ukuran lain), tanpa desimal
  const dearer = (a: PricePackage, b: PricePackage) => a.price * b.size > b.price * a.size;

  /*
   * Urutan terpanjang (dari ukuran kecil ke besar) yang harga per satuannya turun. Bobot: setiap harga K (jumlah lebih
   * penting), Harga Jual K × (n + 1) supaya selalu ikut, ditambah n − i supaya bila sama panjang paket lebih kecil yang
   * dipertahankan. K = n² + 1 lebih besar dari jumlah semua tambahan n − i, jadi tambahan itu hanya pemecah seri.
   */
  const n = items.length;
  const K = n * n + 1;
  const weight = (i: number) => (isBase(items[i]) ? K * (n + 1) : 0) + K + (n - i);
  const best = items.map((_, i) => weight(i));
  const prev = items.map(() => -1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (dearer(items[j], items[i]) && best[j] + weight(i) > best[i]) {
        best[i] = best[j] + weight(i);
        prev[i] = j;
      }
    }
  }
  const kept = new Set<number>();
  for (let i = best.indexOf(Math.max(...best)); i >= 0; i = prev[i]) kept.add(i);

  const per = unit === 'pcs' ? 'pcs' : 'kg';
  const name = (pricePackage: PricePackage, self: boolean) => (isBase(pricePackage) ? 'Harga Jual' : `paket ${qtyText(unit, pricePackage.size)}${self ? ' ini' : ''}`);
  /*
   * Kalimat peringatan (pemilik 02/11/2026, Log Q-70/Q-71): aturannya ditulis dulu, lalu "tetapi" + kenyataannya dari sisi
   * paket yang ditandai, supaya arah "lebih murah / lebih mahal" tidak tampak bertentangan dengan aturannya.
   *
   * Kedua harga selalu dibandingkan pada **ukuran yang lebih besar dari keduanya** (pemilik 02/11/2026: paket 3 kg dengan
   * paket 2 kg dibandingkan di 3 kg, bukan di 6 kg = kelipatan persekutuannya). Sisi yang lebih kecil dihitung untuk ukuran
   * itu: bila pas kelipatan, "jumlah paket × harga paket" (mis. 4 × Rp7.500); bila tidak, "jumlah × harga per gram / pcs"
   * seperti baris Grosir di Coba Hitung (mis. 3.000 gram × Rp30,25). Setelah × selalu harga, jadi bisa dicek dengan kalkulator.
   * `self` false = untuk dialog (tanpa "ini").
   *
   * Pembandingnya harga terdekat yang bertentangan, ditambah Harga Jual bila juga bertentangan (pemilik 02/11/2026, Log
   * Q-72 pilihan B: harga eceran paling mudah dipahami); dua pembanding ditulis sebagai poin. Semua pembanding selalu di sisi
   * yang sama (lebih kecil semua atau lebih besar semua), karena harga yang dipertahankan sudah urut turun per satuan.
   * Huruf tebal (Q-72 pilihan C): paket yang diperiksa, kata perbandingannya, dan kedua nominal yang dibandingkan.
   */
  const message = (pkg: PricePackage, others: PricePackage[], self: boolean): RichMessage => {
    const plain = (text: string): TextPart => ({ text });
    const bold = (text: string): TextPart => ({ text, strong: true });
    const big = pkg.size > others[0].size;
    const comps = others.map((other) => {
      const [small, large] = big ? [other, pkg] : [pkg, other];
      const times = large.size / small.size;
      const multiply = Number.isInteger(times)
        ? `${formatAngka(times)} × ${formatRupiah(small.price)}`
        : `${formatAngka(large.size)} ${unit === 'pcs' ? 'pcs' : 'gram'} × ${formatRupiahPecahan(small.price / small.size)}`;
      return {
        other,
        relation: !dearer(large, small) ? 'sama dengan' : big ? 'lebih mahal dari' : 'lebih murah dari',
        calc: `${multiply} = `,
        total: formatRupiahPecahan((large.size * small.price) / small.size),
      };
    });
    const rule = big ? `Paket yang lebih besar biasanya lebih murah per ${per}, tetapi ` : `Paket yang lebih kecil biasanya lebih mahal per ${per}, tetapi `;
    const own = name(pkg, self);

    if (big) {
      // Paket ini yang lebih besar: harganya dibandingkan dengan membeli ukuran yang sama memakai harga yang lebih kecil
      const ownText = `${own} (${formatRupiah(pkg.price)})`;
      // "Harga Jual per pcs / per kg": jelas bahwa yang dikalikan harga satu pcs / satu kg, sama dengan keterangan Coba
      // Hitung "harga eceran (Harga Jual per pcs)" (pemilik 04/11/2026, Log Q-95)
      const via = (comparison: (typeof comps)[number]) => [plain(`beli ${qtyText(unit, pkg.size)} dengan ${isBase(comparison.other) ? `Harga Jual per ${per}` : `harga ${name(comparison.other, false)}`} (${comparison.calc}`), bold(comparison.total), plain(')')];
      if (comps.length === 1) return { lead: [plain(rule), bold(`${ownText} ${comps[0].relation}`), plain(' '), ...via(comps[0]), plain('.')], items: [] };
      // Kata perbandingan sama → ditulis sekali di kalimat pembuka; berbeda (mis. lebih mahal dan sama dengan) → di tiap poin
      return comps.every((comparison) => comparison.relation === comps[0].relation)
        ? { lead: [plain(rule), bold(`${ownText} ${comps[0].relation}`), plain(':')], items: comps.map(via) }
        : { lead: [plain(rule), bold(ownText), plain(':')], items: comps.map((comparison) => [bold(comparison.relation), plain(' '), ...via(comparison)]) };
    }
    // Paket ini yang lebih kecil: dihitung untuk ukuran paket pembanding, lalu dibandingkan dengan harga paket itu
    const theirs = (comparison: (typeof comps)[number]) => [plain(' '), bold(comparison.relation), plain(` ${isBase(comparison.other) ? `Harga Jual 1 ${per}` : name(comparison.other, false)} (`), bold(formatRupiah(comparison.other.price)), plain(')')];
    if (comps.length === 1) {
      const comparison = comps[0];
      return { lead: [plain(`${rule}beli ${qtyText(unit, comparison.other.size)} dengan harga `), bold(own), plain(` (${comparison.calc}`), bold(comparison.total), plain(')'), ...theirs(comparison), plain('.')], items: [] };
    }
    return {
      lead: [plain(`${rule}dengan harga `), bold(own), plain(':')],
      items: comps.map((comparison) => [plain(`beli ${qtyText(unit, comparison.other.size)} (${comparison.calc}`), bold(comparison.total), plain(')'), ...theirs(comparison)]),
    };
  };

  const out: PackageWarning[] = [];
  items.forEach((pkg, i) => {
    if (kept.has(i)) return;
    // Harga yang dipertahankan dan bertentangan: lebih kecil tapi tidak lebih mahal, atau lebih besar tapi tidak lebih murah
    const clashes = (pricePackage: PricePackage) => (pricePackage.size < pkg.size ? !dearer(pricePackage, pkg) : !dearer(pkg, pricePackage));
    const clash = [...kept]
      .map((index) => items[index])
      .filter(clashes)
      .sort((a, b) => Math.abs(a.size - pkg.size) - Math.abs(b.size - pkg.size))[0];
    if (!clash) return;
    // Harga Jual (selalu dipertahankan) jadi pembanding kedua bila juga bertentangan (Log Q-72)
    const others = !isBase(clash) && clashes(base) ? [clash, base] : [clash];
    out.push({ pkg, card: message(pkg, others, true), list: message(pkg, others, false) });
  });
  return out;
}

/** Satu baris "Perhitungan pembelian" di kartu hasil: `item` = bagian harga, `ubah` = batas/pembulatan (bertanda ±). */
export interface CalcLine {
  kind: 'item' | 'ubah';
  label: string;
  /** Rupiah; bisa pecahan (mis. 2.250 gram × Rp30,25 = Rp68.062,50), total yang dibayar tetap bilangan bulat. */
  amount: number;
  /** Penjelasan di bawah baris (baris Potongan: asal nominal dan alasannya, Log Q-72/Q-73), boleh berbagian tebal. */
  note?: TextPart[];
}

/** Bagian "Harga acuan paket …": asal harga per gram / per pcs yang dipakai, mis. "Rp8.000 ÷ 250 gram" → "Rp32/gram". */
export interface CalcReference {
  title: string;
  label: string;
  rate: string;
}

/**
 * Rincian satu cara hitung untuk kartu hasil Coba Hitung (template pemilik 02/11/2026, Log Q-68): keterangan singkat sesuai
 * keadaan, harga acuan paket (hanya bila harga per gram / per pcs perlu dihitung), baris perhitungan pembelian, total.
 */
export interface CalcExplanation {
  description: string;
  reference: CalcReference | null;
  lines: CalcLine[];
  total: number;
}

/**
 * Nominal rupiah yang bisa pecahan, untuk rincian hitungan (pemilik 02/11/2026: "Rp30,50/gram", "Rp68.062,50"): bulat →
 * "Rp3.200"; pecahan sampai 2 angka di belakang koma → "Rp30,50"; lebih panjang (mis. Rp10.000 ÷ 300 = 33,333…) ditulis 2
 * angka dengan "±" karena hanya perkiraan. Tanpa tanda minus (tanda ± baris penyesuaian ditambahkan pemanggil).
 */
export function formatRupiahPecahan(fractionalRupiah: number): string {
  const abs = Math.abs(fractionalRupiah);
  const sen = Math.round(abs * 100);
  // Selisih sangat kecil dari pembulatan bilangan pecahan komputer tidak dianggap perkiraan
  const approx = Math.abs(abs * 100 - sen) > 1e-6;
  const cents = sen % 100;
  return `${approx ? '±' : ''}Rp${formatAngka((sen - cents) / 100)}${cents ? `,${String(cents).padStart(2, '0')}` : ''}`;
}

/**
 * Rincian satu hasil `calcPrice` untuk dibaca user awam (template pemilik 02/11/2026, Log Q-68). Harga per satuan ditulis per
 * gram (berat) / per pcs, jumlah di dalam perkalian selalu gram / pcs, paket disebut "Paket ½ kg" (lebih dari satu kali:
 * "Paket 10 pcs: 4 × Rp18.000"; Harga Jual produk berat = "Paket 1 kg"). Tanpa baris subtotal. Batas paket berikutnya dan pembulatan jadi baris penyesuaian ±; pembulatan dihitung
 * dari jumlah baris yang ditampilkan supaya rinciannya selalu pas dengan total.
 */
export function explainCalc(calcResult: CalcResult, unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[]): CalcExplanation {
  const pcs = unit === 'pcs';
  const per = pcs ? 'pcs' : 'gram';
  const qtyIn = (quantity: number) => `${formatAngka(quantity)} ${per}`;
  const name = (pricePackage: PricePackage) => `paket ${qtyText(unit, pricePackage.size)}`;
  /*
   * Baris paket (pemilik 02/11/2026, Log Q-71): nama paket di depan; bila dipakai lebih dari sekali ditulis "jumlah × harga
   * paket" ("Paket 10 pcs: 4 × Rp18.000"), polanya sama dengan baris sisa ("Sisa 9 pcs × Rp2.000"): setelah × selalu harga.
   */
  const pkgLine = (pricePackage: PricePackage, count: number) => `${capital(name(pricePackage))}${count > 1 ? `: ${formatAngka(count)} × ${formatRupiah(pricePackage.price)}` : ''}`;
  const reference = (pricePackage: PricePackage): CalcReference => ({
    title: `Harga acuan ${name(pricePackage)}`,
    label: `${formatRupiah(pricePackage.price)} ÷ ${qtyIn(pricePackage.size)}`,
    rate: `${formatRupiahPecahan(pricePackage.price / pricePackage.size)}/${per}`,
  });
  // Harga eceran: pcs = Harga Jual per pcs (tanpa bagian acuan); berat = paket terkecil, atau Harga Jual sebagai paket 1 kg
  const retailBasis = (b: PricePackage | null): PricePackage => b ?? (pcs ? { size: 1, price: basePrice } : { size: BASE_PACKAGE_GRAM, price: basePrice });
  const retailNote = pcs ? 'harga eceran (Harga Jual per pcs)' : 'harga eceran berdasarkan harga per gram paket acuan';
  const hasPackages = withBasePackage(unit, basePrice, pkgs).length > 0;
  const lines: CalcLine[] = [];
  let ref: CalcReference | null = null;
  let retailLine: CalcLine | null = null;
  let description: string;

  if (calcResult.mode === 'sisa') {
    for (const { pkg, count } of calcResult.packages) lines.push({ kind: 'item', label: pkgLine(pkg, count), amount: count * pkg.price });
    if (calcResult.retail) {
      const b = retailBasis(calcResult.retail.basis);
      if (!pcs) ref = reference(b);
      const label = `${calcResult.packages.length ? 'Sisa ' : ''}${qtyIn(calcResult.retail.qty)} × ${formatRupiahPecahan(b.price / b.size)}`;
      retailLine = { kind: 'item', label, amount: (calcResult.retail.qty * b.price) / b.size };
      lines.push(retailLine);
      description = hasPackages
        ? `Barang dihitung menggunakan harga paket terlebih dahulu. Jika ada sisa, sisanya menggunakan ${retailNote}.`
        : `Belum ada harga paket, jadi seluruh jumlah pembelian menggunakan ${retailNote}.`;
    } else if (calcResult.packages.length === 1 && calcResult.packages[0].count === 1) {
      description = 'Jumlah pembelian sama dengan ukuran paket, tanpa perhitungan sisa eceran.';
    } else if (calcResult.packages.length === 1) {
      // Satu jenis paket beberapa kali (mis. Paket 2 kg × 2): bukan "kombinasi"
      description = 'Jumlah pembelian dipenuhi menggunakan beberapa paket utuh yang sama, tanpa perhitungan sisa eceran.';
    } else {
      description = 'Jumlah pembelian dipenuhi menggunakan kombinasi paket utuh, tanpa perhitungan sisa eceran.';
    }
  } else if (calcResult.wholesale && calcResult.wholesale.qty === calcResult.wholesale.basis.size) {
    // Jumlah beli pas satu paket: harga paket langsung, tanpa harga per gram
    lines.push({ kind: 'item', label: pkgLine(calcResult.wholesale.basis, 1), amount: calcResult.wholesale.basis.price });
    description = 'Jumlah pembelian sama dengan ukuran paket. Harga paket digunakan secara langsung.';
  } else {
    const b = calcResult.wholesale ? calcResult.wholesale.basis : retailBasis(calcResult.retail?.basis ?? null);
    lines.push({ kind: 'item', label: `${qtyIn(calcResult.qty)} × ${formatRupiahPecahan(b.price / b.size)}`, amount: (calcResult.qty * b.price) / b.size });
    if (calcResult.wholesale || !pcs) {
      ref = reference(b);
      description = `Harga per ${per} dihitung dari paket acuan, lalu dikalikan dengan seluruh jumlah pembelian.`;
    } else {
      // pcs di bawah paket terkecil: Harga Jual per pcs sudah harga per pcs, jadi tanpa bagian acuan
      description = hasPackages
        ? `Jumlah pembelian belum mencapai paket terkecil, jadi seluruhnya menggunakan ${retailNote}.`
        : `Belum ada harga paket, jadi seluruh jumlah pembelian menggunakan ${retailNote}.`;
    }
  }

  /*
   * Batas paket berikutnya (E.2, Log Q-66/Q-70): jumlah yang lebih sedikit tidak boleh lebih mahal dari paket yang lebih
   * besar, jadi harganya disamakan; barisnya "Potongan" (−) dengan penjelasan di bawahnya (pemilik 02/11/2026, Log Q-72:
   * baris minus tanpa nama membingungkan). Batas bertingkat (mis. Telur 1.990 gram: 490 gram → ½ kg,
   * 990 gram → 1 kg, seluruhnya → 2 kg) digabung jadi satu baris dengan batas yang terluar, karena harga bagian itu sudah
   * sama dengan paket tersebut dan potongannya = jumlah semua potongan. Bila yang dibatasi hanya bagian ujung (bukan
   * seluruh jumlah), bagian itu disebut dengan nama baris di atasnya, mis. "Paket 10 pcs (40 pcs) + sisa 9 pcs = 49 pcs,
   * harganya Rp90.000", supaya kata "sisa" hanya berarti sisa eceran.
   */
  if (calcResult.caps.length) {
    const outer = calcResult.caps[calcResult.caps.length - 1];
    let head: string;
    if (outer.qty === calcResult.qty) {
      const sum = lines.reduce((total, line) => total + line.amount, 0);
      head = `${lines.length > 1 ? 'Semua baris' : 'Baris'} di atas berjumlah ${formatRupiahPecahan(sum)}.`;
    } else {
      /*
       * Isi bagian ujung: sisa eceran, lalu paket yang diambil mulai dari yang terkecil sampai ukurannya tercapai. Paket
       * yang dipakai lebih dari sekali ditulis berapa kalinya, mis. "Paket 10 pcs (4×)", supaya tidak terbaca 10 + 9 = 19
       * (pemilik 02/11/2026, Log Q-73).
       */
      let left = outer.qty - (calcResult.retail?.qty ?? 0);
      let sum = retailLine?.amount ?? 0;
      let multi = false;
      const parts: string[] = [];
      for (const { pkg, count } of [...calcResult.packages].reverse()) {
        const useCount = Math.min(count, Math.floor(left / pkg.size));
        if (useCount > 0) {
          parts.unshift(`${name(pkg)}${useCount > 1 ? ` (${formatAngka(useCount)}×)` : ''}`);
          sum += useCount * pkg.price;
          multi ||= useCount > 1;
        }
        left -= useCount * pkg.size;
      }
      if (calcResult.retail) parts.push(`sisa ${qtyIn(calcResult.retail.qty)}`);
      // Jumlahnya ("= 49 pcs") ditulis bila bagiannya lebih dari satu atau ada paket yang dipakai lebih dari sekali, mis.
      // "Paket 10 pcs (4×) = 40 pcs" (90 pcs = 50 + 4 × 10 tanpa sisa); satu paket saja sudah jelas ukurannya
      // Hanya kata pertama berhuruf besar: "Paket ½ kg + paket ¼ kg + sisa 240 gram"
      head = `${capital(parts.join(' + '))}${parts.length > 1 || multi ? ` = ${qtyIn(outer.qty)}` : ''}, harganya ${formatRupiahPecahan(sum)}.`;
    }
    const saving = calcResult.caps.reduce((total, cap) => total + cap.saving, 0);
    // Kalimat pertama (asal angkanya) tebal; kalimat kedua menyebut bahwa harganya disamakan lewat potongan (pemilik 02/11/2026, Log Q-73)
    const note: TextPart[] = [
      { text: head, strong: true },
      { text: ` Ini lebih mahal dari ${name(outer.pkg)} (${formatRupiah(outer.pkg.price)}), jadi diberi potongan ${formatRupiah(saving)} supaya harganya sama dengan ${name(outer.pkg)}.` },
    ];
    lines.push({ kind: 'ubah', label: 'Potongan', amount: -saving, note });
  }
  // Pembulatan = total − jumlah baris di atas (termasuk pecahan rupiah dari harga per gram), jadi rinciannya pas
  const shown = lines.reduce((total, line) => total + line.amount, 0);
  const rounding = calcResult.total - shown;
  // Sisa pecahan sangat kecil dari hitungan bilangan pecahan komputer dianggap 0
  if (Math.abs(rounding) > 1e-6) lines.push({ kind: 'ubah', label: 'Pembulatan', amount: rounding });

  return { description, reference: ref, lines, total: calcResult.total };
}

/** Jumlah lebih banyak yang harganya tidak lebih mahal dari jumlah beli (Log Q-69). */
export interface MoreForSamePrice {
  /** Jumlah yang disarankan (pcs / gram) dan cara membacanya ("¼ kg", "1¼ kg", "100 pcs"). */
  qty: number;
  qtyText: string;
  /** Selisihnya dengan jumlah beli, mis. "10 gram". */
  extraText: string;
  total: number;
}

/**
 * Pemberitahuan "harganya sama dengan …" (usul pemilik, Log Q-69 pilihan C, disetujui 02/11/2026): dicari jumlah terkecil
 * yang lebih banyak dari jumlah beli tetapi harganya sama (atau lebih murah). Pemicunya harga, bukan "ukurannya mendekati",
 * jadi selalu tepat. Calonnya: bagian ujung jumlah beli (sisa eceran, lalu sisa + paket terakhir, dst., sampai seluruh
 * jumlah) diganti paket terkecil yang lebih besar dari bagian itu, mis. Telur 490 gram = ¼ kg + 240 gram → 240 gram diganti
 * ¼ kg → 500 gram; Kopi 99 pcs → sisa 9 pcs diganti 10 pcs → 100 pcs. Cara Grosir menghitung seluruh jumlah sekaligus, jadi
 * calonnya hanya paket terkecil yang lebih besar dari jumlah beli. Tidak pernah mengganti jumlah otomatis.
 */
export function moreForSamePrice(calcResult: CalcResult, unit: ProductUnit, basePrice: number, pkgs: readonly PricePackage[], settings: PriceSettings = DEFAULT_PRICE_SETTINGS): MoreForSamePrice | null {
  if (calcResult.qty <= 0) return null;
  const sorted = withBasePackage(unit, basePrice, pkgs);
  // Titik ujung: sisa eceran, lalu ditambah paket yang diambil dari yang terkecil (urutan sama dengan pemeriksaan batas)
  const tails: number[] = [];
  if (calcResult.mode === 'sisa') {
    let t = calcResult.retail?.qty ?? 0;
    if (t > 0) tails.push(t);
    for (const { pkg, count } of [...calcResult.packages].reverse()) {
      for (let i = 0; i < count; i++) tails.push((t += pkg.size));
    }
  } else {
    tails.push(calcResult.qty);
  }
  // Calon jumlah: ujung sepanjang t diganti paket terkecil yang lebih besar dari t; yang terkecil dicoba dulu
  const candidates = new Set<number>();
  for (const t of tails) {
    const next = sorted.find((pricePackage) => pricePackage.size > t);
    if (next) candidates.add(calcResult.qty - t + next.size);
  }
  for (const qty of [...candidates].sort((a, b) => a - b)) {
    const total = calcPrice(calcResult.mode, unit, basePrice, pkgs, qty, settings).total;
    if (total <= calcResult.total) return { qty, qtyText: qtyText(unit, qty), extraText: `${formatAngka(qty - calcResult.qty)} ${unit === 'pcs' ? 'pcs' : 'gram'}`, total };
  }
  return null;
}

/** Paket sama persis (ukuran dan harga, tanpa peduli urutan)? Untuk mendeteksi perubahan di form. */
export function samePackages(a: readonly PricePackage[], b: readonly PricePackage[]): boolean {
  const key = (packages: readonly PricePackage[]) => bySize(packages).map((pricePackage) => `${pricePackage.size}:${pricePackage.price}`).join(',');
  return key(a) === key(b);
}

/** Ukuran paket untuk dibaca user: "10 pcs", "¼ kg", "1 kg", "100 gram". */
export const formatPackageSize = (unit: ProductUnit, size: number) => (unit === 'pcs' ? `${formatAngka(size)} pcs` : formatBerat(size));
