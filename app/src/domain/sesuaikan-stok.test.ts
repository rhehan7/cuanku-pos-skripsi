import { adjustErrors, adjustSummary, applyAdjustment, exactAverageCost, notePlaceholder, REASONS, reasonBlocked, shortDate, unitCost, type AdjustDraft, type StockState } from './sesuaikan-stok';

// Contoh spesifikasi §1.8: Gula Pasir 4 kg, Nilai Rp52.000 (Harga Modal Rp13.000/kg), Harga Beli Terakhir Rp13.500/kg
const GULA: StockState = { unit: 'kg', stock: 4000, inventoryValue: 52_000_000, lastPurchasePrice: 13500 };
// Kopi ABC 25 pcs, Nilai Rp43.750 (Rp1.750/pcs), Harga Beli Terakhir Rp1.800/pcs
const KOPI: StockState = { unit: 'pcs', stock: 25, inventoryValue: 43_750_000, lastPurchasePrice: 1800 };
// Sabun Cuci X: stok 0, belum pernah ada Barang Masuk
const SABUN: StockState = { unit: 'pcs', stock: 0, inventoryValue: 0, lastPurchasePrice: null };

const draft = (d: Partial<AdjustDraft>): AdjustDraft => ({ direction: 'tambah', qty: 0, reason: null, totalCost: 0, note: '', ...d });

describe('applyAdjustment (§1.8 perlakuan per alasan, E.1)', () => {
  it('Barang Masuk berat (mockup Gula): 4 kg → 12 kg, Rp52.000 → Rp164.000, Harga Modal Rp13.667/kg, Harga Beli Rp14.000/kg', () => {
    const d = draft({ qty: 8000, reason: 'BARANG_MASUK', totalCost: 112000 });
    expect(applyAdjustment(GULA, d)).toEqual({ stockAfter: 12000, valueAfter: 164_000_000, valueDelta: 112_000_000, lastPriceAfter: 14000, cashOut: 112000 });
    expect(adjustSummary(GULA, d)).toEqual([
      { label: 'Stok', before: '4 kg', after: '12 kg', changed: true },
      { label: 'Nilai Persediaan', before: 'Rp52.000', after: 'Rp164.000', changed: true },
      { label: 'Harga Modal (Rata-rata)', before: 'Rp13.000/kg', after: 'Rp13.667/kg', changed: true },
      { label: 'Harga Beli Terakhir', before: 'Rp13.500/kg', after: 'Rp14.000/kg', changed: true },
    ]);
  });
  it('Barang Masuk pcs (mockup Kopi): 25 → 75 pcs, Rp43.750 → Rp138.750, Rp1.750 → Rp1.850/pcs, Rp1.800 → Rp1.900/pcs', () => {
    const d = draft({ qty: 50, reason: 'BARANG_MASUK', totalCost: 95000 });
    expect(adjustSummary(KOPI, d).map((r) => [r.before, r.after])).toEqual([
      ['25 pcs', '75 pcs'],
      ['Rp43.750', 'Rp138.750'],
      ['Rp1.750/pcs', 'Rp1.850/pcs'],
      ['Rp1.800/pcs', 'Rp1.900/pcs'],
    ]);
  });
  it('Pemberian Sampel (contoh spesifikasi): Kopi +10 pcs → nilai +Rp18.000 (10 × Harga Beli Terakhir), tanpa uang keluar, Harga Beli tetap', () => {
    const r = applyAdjustment(KOPI, draft({ qty: 10, reason: 'PEMBERIAN_SAMPEL' }));
    expect(r).toEqual({ stockAfter: 35, valueAfter: 61_750_000, valueDelta: 18_000_000, lastPriceAfter: 1800, cashOut: 0 });
    // Harga Modal dihitung ulang: 61.750 ÷ 35
    expect(exactAverageCost({ unit: 'pcs', stock: 35, inventoryValue: r.valueAfter })).toBeCloseTo(1764.29, 2);
  });
  it('Pemberian Sampel tanpa Harga Beli Terakhir: dasar Rp1 per pcs / per kg', () => {
    expect(applyAdjustment(SABUN, draft({ qty: 3, reason: 'PEMBERIAN_SAMPEL' })).valueDelta).toBe(3000);
    expect(applyAdjustment({ unit: 'kg', stock: 0, inventoryValue: 0, lastPurchasePrice: null }, draft({ qty: 500, reason: 'PEMBERIAN_SAMPEL' })).valueDelta).toBe(500);
  });
  it('Kurang (Rusak/Hilang/Koreksi/Lainnya): nilai − jumlah × Harga Modal, Harga Modal tetap', () => {
    for (const reason of ['BARANG_RUSAK', 'BARANG_HILANG', 'KOREKSI_STOK', 'LAINNYA'] as const) {
      const r = applyAdjustment(GULA, draft({ direction: 'kurang', qty: 1000, reason }));
      expect(r).toEqual({ stockAfter: 3000, valueAfter: 39_000_000, valueDelta: -13_000_000, lastPriceAfter: 13500, cashOut: 0 });
      expect(exactAverageCost({ unit: 'kg', stock: r.stockAfter, inventoryValue: r.valueAfter })).toBe(13000);
    }
  });
  it('Kurang seluruh stok: nilai jadi tepat 0 (tanpa sisa pembulatan)', () => {
    const odd: StockState = { unit: 'pcs', stock: 3, inventoryValue: 10_000_000, lastPurchasePrice: 3333 };
    expect(applyAdjustment(odd, draft({ direction: 'kurang', qty: 3, reason: 'BARANG_HILANG' })).valueAfter).toBe(0);
    // Sebagian: sebanding (10.000 × 1/3), sisa nilai tetap tepat
    expect(applyAdjustment(odd, draft({ direction: 'kurang', qty: 1, reason: 'BARANG_HILANG' })).valueAfter).toBe(6_666_667);
  });
  it('Koreksi / Lainnya Tambah: nilai + jumlah × Harga Modal, Harga Modal dan Harga Beli tetap', () => {
    const r = applyAdjustment(KOPI, draft({ qty: 5, reason: 'KOREKSI_STOK' }));
    expect(r).toEqual({ stockAfter: 30, valueAfter: 52_500_000, valueDelta: 8_750_000, lastPriceAfter: 1800, cashOut: 0 });
  });
});

describe('adjustErrors / reasonBlocked (§1.8 aturan field)', () => {
  it('wajib: jumlah, alasan, total biaya (Barang Masuk), keterangan (Lainnya)', () => {
    expect(adjustErrors(KOPI, draft({}))).toEqual({ qty: 'Isi jumlah yang ditambah atau dikurangi.', reason: 'Pilih alasan.' });
    expect(adjustErrors(KOPI, draft({ qty: 5, reason: 'BARANG_MASUK' }))).toEqual({ totalCost: 'Isi total biaya pembelian.' });
    expect(adjustErrors(KOPI, draft({ qty: 5, reason: 'LAINNYA' }))).toEqual({ note: 'Isi keterangan untuk alasan Lainnya.' });
    expect(adjustErrors(KOPI, draft({ qty: 5, reason: 'LAINNYA', note: 'Ditemukan di gudang' }))).toEqual({});
  });
  it('Kurang tidak boleh melebihi stok saat ini', () => {
    expect(adjustErrors(GULA, draft({ direction: 'kurang', qty: 4500, reason: 'BARANG_RUSAK' }))).toEqual({ qty: 'Jumlah melebihi stok saat ini (4 kg).' });
    expect(adjustErrors(SABUN, draft({ direction: 'kurang', qty: 1, reason: 'BARANG_RUSAK' }))).toEqual({ qty: 'Stok saat ini 0, jadi tidak ada yang bisa dikurangi.' });
    expect(adjustErrors(GULA, draft({ direction: 'kurang', qty: 4000, reason: 'BARANG_RUSAK' }))).toEqual({});
  });
  it('contoh Sabun Cuci X: belum punya Harga Modal → Koreksi Stok / Lainnya Tambah tidak tersedia, Kurang tetap ada', () => {
    expect(reasonBlocked(SABUN, 'tambah', 'KOREKSI_STOK')).toBe('Belum ada Harga Modal karena stok saat ini 0, jadi gunakan Barang Masuk atau Pemberian Sampel.');
    expect(reasonBlocked(SABUN, 'tambah', 'LAINNYA')).toBe('Belum ada Harga Modal karena stok saat ini 0, jadi gunakan Barang Masuk atau Pemberian Sampel.');
    expect(reasonBlocked(SABUN, 'tambah', 'BARANG_MASUK')).toBeNull();
    expect(reasonBlocked(SABUN, 'tambah', 'PEMBERIAN_SAMPEL')).toBeNull();
    expect(reasonBlocked(KOPI, 'tambah', 'KOREKSI_STOK')).toBeNull();
    expect(adjustErrors(SABUN, draft({ qty: 3, reason: 'KOREKSI_STOK' })).reason).toBe('Belum ada Harga Modal karena stok saat ini 0, jadi gunakan Barang Masuk atau Pemberian Sampel.');
  });
});

describe('adjustSummary / unitCost / shortDate', () => {
  it('isian belum lengkap: sesudah = sebelum, tidak ada yang berubah', () => {
    expect(adjustSummary(KOPI, draft({ qty: 5 })).every((r) => !r.changed && r.before === r.after)).toBe(true);
  });
  it('keterangan Lainnya yang belum diisi tidak menahan ringkasan', () => {
    expect(adjustSummary(KOPI, draft({ qty: 5, reason: 'LAINNYA' }))[0]).toEqual({ label: 'Stok', before: '25 pcs', after: '30 pcs', changed: true });
  });
  it('stok 0 dan belum pernah ada stok masuk → Harga Modal dan Harga Beli "—"', () => {
    const rows = adjustSummary(SABUN, draft({ qty: 3, reason: 'BARANG_MASUK', totalCost: 9000 }));
    expect(rows.slice(2).map((r) => [r.before, r.after])).toEqual([
      ['—', 'Rp3.000/pcs'],
      ['—', 'Rp3.000/pcs'],
    ]);
  });
  it('Harga Beli/Satuan per kg dari gram, bisa pecahan', () => {
    expect(unitCost('kg', 8000, 112000)).toBe(14000);
    expect(unitCost('kg', 750, 10000)).toBeCloseTo(13333.33, 2);
    expect(unitCost('pcs', 50, 95000)).toBe(1900);
    expect(unitCost('pcs', 0, 95000)).toBeNull();
  });
  it('tanggal belanja singkat', () => {
    expect(shortDate('2026-10-05T09:00:00')).toBe('05 Okt');
  });
});

describe('Contoh Keterangan sesuai alasan (Log Q-345)', () => {
  it('setiap alasan punya contoh yang cocok; Lainnya wajib; belum memilih → ajakan umum', () => {
    expect(notePlaceholder('tambah', 'BARANG_MASUK')).toBe('Opsional, contoh: dari Toko Makmur');
    expect(notePlaceholder('kurang', 'KOREKSI_STOK')).toBe('Opsional, contoh: salah catat jumlah sebelumnya');
    expect(notePlaceholder('kurang', 'LAINNYA')).toMatch(/^Wajib diisi/);
    expect(notePlaceholder('tambah', null)).toBe('Opsional, catatan untuk diingat nanti');
    // "dari Toko Makmur" hanya untuk Barang Masuk (temuan pemilik: contoh itu tidak nyambung untuk alasan lain)
    for (const direction of ['tambah', 'kurang'] as const)
      for (const reason of REASONS[direction].filter((r) => r !== 'BARANG_MASUK')) expect(notePlaceholder(direction, reason)).not.toContain('Toko Makmur');
  });
});
