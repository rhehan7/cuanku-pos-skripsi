import {
  bulkPreviewRow,
  chainBulkPreviews,
  finishDialogText,
  finishProblem,
  finishToastText,
  planEstimate,
  costPrice,
  addToShoppingProblem,
  cleanPlace,
  groupName,
  historyTitles,
  historyVisible,
  obtainedTotal,
  estimatedCost,
  estimatedTotal,
  lineSaveProblem,
  startLine,
  targetProblem,
  planBlock,
  searchShoppingHistory,
  addAgainQuestion,
  shoppingCost,
} from './rencana-belanja';

describe('Estimasi biaya Rencana Belanja (§4.1)', () => {
  it('contoh spesifikasi: Kopi 10 pcs × Rp1.800 = Rp18.000; Gula 5 kg × Rp14.000 = Rp70.000', () => {
    expect(estimatedCost('pcs', 10, 1_800)).toBe(18_000);
    expect(estimatedCost('kg', 5_000, 14_000)).toBe(70_000);
  });
  it('berat dibulatkan ke rupiah per item (setengah ke atas, Log Q-92)', () => {
    // 333 gram × Rp15.000/kg = Rp4.995; 250 gram × Rp13.002/kg = Rp3.250,5 → Rp3.251
    expect(estimatedCost('kg', 333, 15_000)).toBe(4_995);
    expect(estimatedCost('kg', 250, 13_002)).toBe(3_251);
  });
  it('Harga Beli Terakhir kosong atau Rp1 (sampel baru) → "—" (null)', () => {
    expect(estimatedCost('pcs', 10, null)).toBeNull();
    expect(estimatedCost('pcs', 10, 1)).toBeNull();
  });
  it('Estimasi Total = Σ angka baris; item "—" dihitung terpisah', () => {
    expect(estimatedTotal([{ cost: 18_000 }, { cost: 70_000 }, { cost: null }])).toEqual({ total: 88_000, unknown: 1 });
    expect(estimatedTotal([])).toEqual({ total: 0, unknown: 0 });
  });
});

describe('Validasi Target dua lapis (§4.4)', () => {
  it('lapis 1: Target harus > 0', () => {
    expect(targetProblem(null)).not.toBeNull();
    expect(targetProblem(0)).not.toBeNull();
    expect(targetProblem(1)).toBeNull();
  });
});

describe('Sedang Belanja: otomatis sampai diubah manual (§4.5)', () => {
  const kopi = startLine('pcs', 10, 1_800);

  it('awal: Didapat = Target, Total Biaya = Didapat × Harga Beli Terakhir', () => {
    expect(kopi).toMatchObject({ target: 10, got: 10, cost: 18_000, gotManual: false, costManual: false });
  });
  it('tanpa Harga Beli Terakhir dan tanpa perkiraan: Total Biaya kosong sampai diisi user', () => {
    const baru = startLine('kg', 2_000, null);
    expect(baru.cost).toBeNull();
  });
  it('tanpa Harga Beli Terakhir tetapi ada Perkiraan Harga Beli: Total Biaya awal = Didapat × perkiraan (Q-324)', () => {
    // 1,5 kg × Rp14.000/kg = Rp21.000; Rp1 = harga sampel produk baru, dianggap belum ada
    const gula = startLine('kg', 1_500, 1, 14_000);
    expect(gula).toMatchObject({ got: 1_500, cost: 21_000 });
  });
  it('Harga Beli Terakhir ada → perkiraan tidak dipakai', () => {
    expect(costPrice(1_800, 2_500)).toBe(1_800);
    expect(costPrice(null, 2_500)).toBe(2_500);
    expect(costPrice(null, null)).toBeNull();
    const line = startLine('pcs', 10, 1_800, 2_500);
    expect(line.cost).toBe(18_000);
  });
  it('[Simpan] kartu hanya bila Target > 0 dan Didapat > 0', () => {
    expect(lineSaveProblem({ target: 0, got: 5 })).toContain('Target');
    expect(lineSaveProblem({ target: 5, got: 0 })).toContain('Didapat');
    expect(lineSaveProblem({ target: 5, got: 5 })).toBeNull();
  });
  it('Total Biaya Pembelian Kegiatan = Σ Total Biaya per produk (contoh §4.5: Rp16.000 + Rp70.000)', () => {
    expect(estimatedTotal([{ cost: 16_000 }, { cost: 70_000 }])).toEqual({ total: 86_000, unknown: 0 });
  });
});

describe('Selesaikan Belanja & barang tidak didapat (Log Q-207, Q-208)', () => {
  it('semua tidak didapat → Selesaikan ditolak dengan arahan Batalkan Belanja', () => {
    expect(finishProblem([{ cost: 1, notObtained: true }])).toContain('Batalkan Belanja');
    expect(finishProblem([{ cost: 1, notObtained: true }, { cost: 2, notObtained: false }])).toBeNull();
  });
  it('Total Biaya Kegiatan hanya dari yang didapat', () => {
    expect(obtainedTotal([{ cost: 16_000, notObtained: false }, { cost: 70_000, notObtained: true }, { cost: null, notObtained: false }])).toEqual({ total: 16_000, unknown: 1, count: 2 });
  });
  it('isi dialog Selesaikan menyebut banyak produk, total, dan langkah berikutnya', () => {
    expect(finishDialogText(5, 86_000, 0)).toBe('5 produk, Total Biaya Rp86.000. Stok belum bertambah: masukkan ke stok lewat Riwayat Belanja.');
    expect(finishDialogText(2, 16_000, 1)).toContain('1 produk belum diisi biayanya');
  });
  it('pesan setelah Selesaikan: hasil + langkah berikutnya (teks pemilik, Log Q-223 c)', () => {
    expect(finishToastText(5, 235_000)).toBe('Belanja selesai: 5 produk, Rp235.000. Selanjutnya, masukkan ke stok.');
  });
});

describe('Estimasi dengan Perkiraan Harga Beli (Log Q-225)', () => {
  it('Harga Beli Terakhir ada → dipakai, perkiraan diabaikan', () => {
    expect(planEstimate('pcs', 10, 1_800, 5_000)).toEqual({ cost: 18_000, guessed: false });
  });
  it('tanpa Harga Beli Terakhir (kosong / Rp1 sampel) → perkiraan user, ditandai perkiraan', () => {
    expect(planEstimate('pcs', 10, null, 2_000)).toEqual({ cost: 20_000, guessed: true });
    expect(planEstimate('pcs', 10, 1, 2_000)).toEqual({ cost: 20_000, guessed: true });
    // Berat: 2½ kg × Rp14.000/kg
    expect(planEstimate('kg', 2_500, null, 14_000)).toEqual({ cost: 35_000, guessed: true });
  });
  it('tanpa keduanya → "—" (tidak ikut Estimasi Total)', () => {
    expect(planEstimate('pcs', 10, null, null)).toEqual({ cost: null, guessed: false });
  });
});

describe('Riwayat Belanja berkelompok per kegiatan (Log Q-209)', () => {
  const s = (id: string, d: Date, total: number, pending: number) => ({ id, finishedAt: d, total, pending });
  it('judul pita "Belanja 5 Okt 2026 · Rp86.000"; dua kegiatan di hari yang sama diberi (1)/(2) menurut waktu', () => {
    const t = historyTitles([s('b', new Date(2026, 9, 5, 15), 20_000, 0), s('a', new Date(2026, 9, 5, 9), 86_000, 2), s('c', new Date(2026, 9, 3, 9), 5_000, 1)]);
    expect(t.get('a')).toBe('Belanja 5 Okt 2026 (1) · Rp86.000');
    expect(t.get('b')).toBe('Belanja 5 Okt 2026 (2) · Rp20.000');
    expect(t.get('c')).toBe('Belanja 3 Okt 2026 · Rp5.000');
  });
  it('pratinjau Q-230: tempat belanja menjadi judul; nomor urut hanya bila hari dan tempatnya sama', () => {
    const at = (h: number) => new Date(2026, 9, 5, h);
    const t = historyTitles([
      { id: 'a', finishedAt: at(9), total: 50_000, pending: 0, place: 'Pasar Induk' },
      { id: 'b', finishedAt: at(11), total: 30_000, pending: 0, place: 'Toko Grosir Sinar' },
      { id: 'c', finishedAt: at(13), total: 10_000, pending: 0, place: null },
    ]);
    expect(t.get('a')).toBe('Pasar Induk · 5 Okt 2026 · Rp50.000');
    expect(t.get('b')).toBe('Toko Grosir Sinar · 5 Okt 2026 · Rp30.000');
    expect(t.get('c')).toBe('Belanja 5 Okt 2026 · Rp10.000');
    expect(cleanPlace('  Pasar   Induk ')).toBe('Pasar Induk');
    expect(cleanPlace('   ')).toBeNull();
  });
  it('Q-237: produk yang dibawa ke kelompok tidak boleh dobel atau sudah ada di kelompok itu', () => {
    const gula = { productId: 'g', name: 'Gula', target: 1000 };
    const kopi = { productId: 'k', name: 'Kopi', target: 5 };
    expect(addToShoppingProblem([], new Set())).toBe('Centang minimal satu produk yang dibeli kali ini.');
    expect(addToShoppingProblem([gula, kopi], new Set())).toBeNull();
    expect(addToShoppingProblem([gula, kopi], new Set(['k']))).toBe('Kopi sudah ada di belanja itu. Hapus centangnya dulu.');
    // Gula dari Rencana + Gula tidak didapat di kelompok lain sekaligus → dobel
    expect(addToShoppingProblem([gula, { ...gula }], new Set())).toBe('Gula sudah ada di belanja itu. Hapus centangnya dulu.');
    expect(addToShoppingProblem([{ ...gula, target: 0 }], new Set())).toBe('Target Gula belum diisi. Ubah Target menjadi lebih dari 0 dulu.');
    expect(groupName(null)).toBe('Toko belum ditulis');
    expect(groupName('Pasar Induk')).toBe('Pasar Induk');
  });
  it('saringan bawaan: hanya yang masih punya produk belum masuk stok', () => {
    expect(historyVisible({ pending: 0 }, 'belum')).toBe(false);
    expect(historyVisible({ pending: 0 }, 'semua')).toBe(true);
    expect(historyVisible({ pending: 2 }, 'belum')).toBe(true);
  });
});

describe('Pratinjau Masukkan semua ke stok (Log Q-219): angka sama dengan Sesuaikan Stok', () => {
  it('stok & Harga Modal sebelum → sesudah (pcs)', () => {
    // Stok 5 pcs bernilai Rp9.000 (mili 9.000.000) + 10 pcs Rp19.000 → 15 pcs, Harga Modal Rp1.800 → Rp1.867
    const row = bulkPreviewRow({ unit: 'pcs', stock: 5, inventoryValue: 9_000_000, lastPurchasePrice: 1_800, price: 2_500 }, 10, 19_000);
    expect(row).toEqual({ stockBefore: 5, stockAfter: 15, costBefore: 1_800, costAfter: 1_867, aboveSellPrice: false });
  });
  it('stok kosong → Harga Modal sebelum "—" (null); harga beli di atas harga jual ditandai', () => {
    const row = bulkPreviewRow({ unit: 'kg', stock: 0, inventoryValue: 0, lastPurchasePrice: null, price: 14_000 }, 5_000, 75_000);
    expect(row).toMatchObject({ stockAfter: 5_000, costBefore: null, costAfter: 15_000, aboveSellPrice: true });
  });
  it('Q-241: produk sama dari dua belanja berantai; yang tidak dicentang tidak mengubah keadaan berikutnya', () => {
    const kopi = { unit: 'pcs' as const, stock: 5, inventoryValue: 9_000_000, lastPurchasePrice: 1_800, price: 2_500 };
    const rows = (picked: boolean) => [
      { productId: 'k', qty: 10, cost: 19_000, picked },
      { productId: 'k', qty: 5, cost: 10_000, picked: true },
      { productId: 'x', qty: 1, cost: null, picked: true },
    ];
    const [a, b, c] = chainBulkPreviews(rows(true), (id) => (id === 'k' ? kopi : null));
    expect([a?.stockBefore, a?.stockAfter, b?.stockBefore, b?.stockAfter]).toEqual([5, 15, 15, 20]);
    expect(c).toBeNull();
    const [, b2] = chainBulkPreviews(rows(false), (id) => (id === 'k' ? kopi : null));
    expect([b2?.stockBefore, b2?.stockAfter]).toEqual([5, 10]);
  });
});

describe('planBlock (Log Q-305)', () => {
  it('bebas di alur belanja → boleh dimasukkan ke Rencana', () => {
    expect(planBlock([])).toBeNull();
  });
  it('Rencana, Sedang Belanja, belum masuk stok → tidak bisa dimasukkan, dengan tanda masing-masing', () => {
    expect(planBlock(['rencana'])?.badge).toBe('inPlan');
    expect(planBlock(['sedang'])?.badge).toBe('shopping');
    expect(planBlock(['riwayat'])?.badge).toBe('boughtPending');
  });
  it('beberapa tempat sekaligus → yang paling dekat dengan langkah berikutnya', () => {
    expect(planBlock(['sedang', 'riwayat'])?.badge).toBe('shopping');
    expect(planBlock(['rencana', 'sedang', 'riwayat'])?.badge).toBe('inPlan');
  });
  it('alasan menunjuk tab yang benar', () => {
    expect(planBlock(['sedang'])?.reason).toContain('tab Sedang Belanja');
    expect(planBlock(['riwayat'])?.reason).toContain('tab Riwayat');
  });
});

describe('searchShoppingHistory (Log Q-306)', () => {
  const sessions = [
    { id: 'b', place: 'Pasar Induk', items: [{ name: 'Gula Pasir' }, { name: 'Telur Ayam' }] },
    { id: 'a', place: null, items: [{ name: 'Gula Merah' }, { name: 'Kopi Kapal Api Mix' }] },
  ];
  it('nama produk, tanpa membedakan huruf besar/kecil, per belanja dalam urutan masukan', () => {
    const hits = searchShoppingHistory(sessions, '  GULA ');
    expect(hits.map((h) => h.session.id)).toEqual(['b', 'a']);
    expect(hits.map((h) => h.items.map((i) => i.name))).toEqual([['Gula Pasir'], ['Gula Merah']]);
  });
  it('nama toko cocok → semua produk belanja itu', () => {
    expect(searchShoppingHistory(sessions, 'pasar')[0].items).toHaveLength(2);
  });
  it('spasi berlebih di tengah diabaikan; kosong / tidak cocok → kosong', () => {
    expect(searchShoppingHistory(sessions, 'kopi   kapal')[0].items[0].name).toBe('Kopi Kapal Api Mix');
    expect(searchShoppingHistory(sessions, '   ')).toEqual([]);
    expect(searchShoppingHistory(sessions, 'sabun')).toEqual([]);
  });
});

describe('addAgainQuestion (Log Q-312 B)', () => {
  it('bebas → tidak ditanya', () => {
    expect(addAgainQuestion('Gula', { sedang: [], riwayat: [] })).toBeNull();
  });
  it('sedang dibelanjakan → menyebut tempatnya, tempat kosong = "Toko belum ditulis"', () => {
    const q = addAgainQuestion('Gula', { sedang: ['Sales Indofood', null], riwayat: [] });
    expect(q?.title).toBe('Gula sedang dibelanjakan');
    expect(q?.body).toContain('Sales Indofood, Toko belum ditulis');
  });
  it('belum masuk stok → mengajak memasukkan ke stok dulu', () => {
    expect(addAgainQuestion('Gula', { sedang: [], riwayat: ['Pasar Induk'] })?.body).toContain('masukkan ke stok dulu');
  });
});

describe('Total biaya belanja', () => {
  test('jumlah biaya item; biaya kosong dihitung 0; tanpa item → 0', () => {
    expect(shoppingCost([{ cost: 15000 }, { cost: null }, { cost: 2500 }])).toBe(17500);
    expect(shoppingCost([])).toBe(0);
  });
});
