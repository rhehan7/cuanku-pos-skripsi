import { calcPrice, completePackages, explainCalc, formatRupiahPecahan, moreForSamePrice, packageWarnings, retailRate, roundPrice, samePackages, validatePackages, type PricePackage, type RichMessage, type TextPart } from './harga-paket';

// Pesan sebagai teks biasa, poin di baris baru diawali "• " (dulu di harga-paket.ts; hanya dipakai tes, Log Q-362)
const richText = (m: RichMessage): string => {
  const join = (parts: TextPart[]) => parts.map((part) => part.text).join('');
  return [join(m.lead), ...m.items.map((item) => `• ${join(item)}`)].join(String.fromCharCode(10));
};

const KOPI: PricePackage[] = [
  { size: 50, price: 85000 },
  { size: 10, price: 18000 },
];
const TELUR: PricePackage[] = [
  { size: 250, price: 8000 },
  { size: 500, price: 15500 },
  { size: 1000, price: 30500 },
  { size: 2000, price: 61000 },
];
const MATI = { rounding: 'mati', direction: 'atas', defaultMode: 'sisa' } as const;

// Penjelasan baris Potongan: kalimat pertama tebal (Log Q-73)
const potongan = (head: string, rest: string) => [{ text: head, strong: true }, { text: ` ${rest}` }];

describe('roundPrice (E.3)', () => {
  it.each([
    [5000, 5000, 5000],
    [5100, 5500, 5000],
    [5250, 5500, 5500],
    [5300, 5500, 5500],
    [5500, 5500, 5500],
    [5700, 6000, 5500],
    [5750, 6000, 6000],
    [5999, 6000, 6000],
  ])('%i → ke atas %i, ke terdekat %i', (amount, atas, terdekat) => {
    expect(roundPrice(amount, 'atas')).toBe(atas);
    expect(roundPrice(amount, 'terdekat')).toBe(terdekat);
  });
});

describe('calcPrice: tabel contoh acuan E.2 (wajib lolos)', () => {
  // Kopi: angka sebelum pembulatan (beforeRounding), kecuali 13 pcs Grosir yang diberi →
  it.each([
    [8, 16000, 16000],
    [12, 22000, 21600],
    [49, 85000, 85000],
    [65, 113000, 110500],
  ])('Kopi %i pcs: Sisa %i, Grosir %i (sebelum pembulatan)', (qty, sisa, semua) => {
    expect(calcPrice('sisa', 'pcs', 2000, KOPI, qty, MATI).total).toBe(sisa);
    expect(calcPrice('semua', 'pcs', 2000, KOPI, qty, MATI).total).toBe(semua);
  });
  it('Kopi 13 pcs: Sisa 24.000, Grosir 23.400 → 23.500', () => {
    expect(calcPrice('sisa', 'pcs', 2000, KOPI, 13).total).toBe(24000);
    const semua = calcPrice('semua', 'pcs', 2000, KOPI, 13);
    expect(semua.beforeRounding).toBe(23400);
    expect(semua.total).toBe(23500);
  });
  it('Kopi 49 pcs: dibatasi harga paket 50 pcs', () => {
    const sisa = calcPrice('sisa', 'pcs', 2000, KOPI, 49);
    expect(sisa.raw).toBe(90000);
    expect(sisa.caps).toEqual([{ qty: 49, pkg: { size: 50, price: 85000 }, saving: 5000 }]);
    const semua = calcPrice('semua', 'pcs', 2000, KOPI, 49);
    expect(semua.raw).toBe(88200);
    expect(semua.total).toBe(85000);
  });
  it.each([
    [750, 23500, 23500],
    [600, 19000, 19000],
    [100, 3500, 3500],
    [1250, 38500, 38500],
  ])('Telur %i g: Sisa %i, Grosir %i (Per item, Ke atas)', (gram, sisa, semua) => {
    expect(calcPrice('sisa', 'kg', 30500, TELUR, gram).total).toBe(sisa);
    expect(calcPrice('semua', 'kg', 30500, TELUR, gram).total).toBe(semua);
  });
  it('Telur 600 g: rincian Sisa = ½ kg + 100 g eceran (tarif ¼ kg)', () => {
    const r = calcPrice('sisa', 'kg', 30500, TELUR, 600);
    expect(r.packages).toEqual([{ pkg: { size: 500, price: 15500 }, count: 1 }]);
    expect(r.retail).toEqual({ qty: 100, amount: 3200, basis: { size: 250, price: 8000 } });
    expect(r.beforeRounding).toBe(18700);
  });
  it('Telur 600 g: Grosir memakai patokan ½ kg', () => {
    const r = calcPrice('semua', 'kg', 30500, TELUR, 600);
    expect(r.wholesale).toEqual({ qty: 600, basis: { size: 500, price: 15500 }, amount: 18600 });
  });
});

describe('calcPrice: keadaan lain', () => {
  it('tanpa paket → harga dasar (pcs dan berat)', () => {
    expect(calcPrice('semua', 'pcs', 2000, [], 3).total).toBe(6000);
    expect(calcPrice('sisa', 'kg', 30500, [], 1500).beforeRounding).toBe(45750);
  });
  // Laporan pemilik 02/11/2026: Telur hanya paket ¼ dan ½ kg, beli 1 kg harus Rp30.500 (Harga Jual), bukan 2 × ½ kg
  it('berat: Harga Jual per kg = harga 1 kg walau paket 1 kg tidak ditulis', () => {
    const half = [{ size: 250, price: 8000 }, { size: 500, price: 15500 }];
    const sisa = calcPrice('sisa', 'kg', 30500, half, 1000);
    expect(sisa.packages).toEqual([{ pkg: { size: 1000, price: 30500 }, count: 1 }]);
    expect(sisa.total).toBe(30500);
    const semua = calcPrice('semua', 'kg', 30500, half, 1000);
    expect(semua.wholesale?.basis).toEqual({ size: 1000, price: 30500 });
    expect(semua.total).toBe(30500);
    // 990 g: ½ + ¼ + 240 g × 32 = 31.180, lebih mahal dari 1 kg → dibatasi Harga Jual
    const near = calcPrice('sisa', 'kg', 30500, half, 990);
    expect(near.raw).toBe(31180);
    // Sisa 490 g (¼ kg + 240 g = 15.680) dibatasi paket ½ kg dulu, lalu seluruh 990 g dibatasi Harga Jual 1 kg
    expect(near.caps).toEqual([
      { qty: 490, pkg: { size: 500, price: 15500 }, saving: 180 },
      { qty: 990, pkg: { size: 1000, price: 30500 }, saving: 500 },
    ]);
    expect(near.total).toBe(30500);
  });
  // Temuan simulasi 02/11/2026: batas juga untuk sisa setelah paket besar diambil (Log Q-66)
  it('Sisa: 99 pcs Kopi tidak lebih mahal dari 100 pcs (sisa 49 pcs dibatasi paket 50)', () => {
    const r = calcPrice('sisa', 'pcs', 2000, KOPI, 99);
    expect(r.raw).toBe(175000);
    expect(r.caps).toEqual([{ qty: 49, pkg: { size: 50, price: 85000 }, saving: 5000 }]);
    expect(r.total).toBe(170000);
    // Paket ditulis bersama jumlahnya supaya tidak terbaca 10 + 9 = 19 (pemilik 02/11/2026, Log Q-72)
    expect(explainCalc(r, 'pcs', 2000, KOPI).lines.at(-1)).toEqual({
      kind: 'ubah',
      label: 'Potongan',
      amount: -5000,
      note: potongan('Paket 10 pcs (4×) + sisa 9 pcs = 49 pcs, harganya Rp90.000.', 'Ini lebih mahal dari paket 50 pcs (Rp85.000), jadi diberi potongan Rp5.000 supaya harganya sama dengan paket 50 pcs.'),
    });
  });
  it('Sisa: Telur 1.490 g tidak lebih mahal dari 1½ kg', () => {
    expect(calcPrice('sisa', 'kg', 30500, TELUR, 1490).total).toBe(46000);
    expect(calcPrice('sisa', 'kg', 30500, TELUR, 1500).total).toBe(46000);
  });
  it('batas Harga Jual ditulis sebagai harga paket 1 kg', () => {
    const half = [{ size: 250, price: 8000 }, { size: 500, price: 15500 }];
    expect(explainCalc(calcPrice('semua', 'kg', 30500, half, 990), 'kg', 30500, half).lines.at(-1)).toEqual({
      kind: 'ubah',
      label: 'Potongan',
      amount: -190,
      note: potongan('Baris di atas berjumlah Rp30.690.', 'Ini lebih mahal dari paket 1 kg (Rp30.500), jadi diberi potongan Rp190 supaya harganya sama dengan paket 1 kg.'),
    });
  });
  it('berat: paket 1 kg dari data lama diganti Harga Jual', () => {
    expect(calcPrice('sisa', 'kg', 30500, [{ size: 1000, price: 29000 }], 1000).total).toBe(30500);
  });
  it('jumlah 0 → total 0', () => {
    expect(calcPrice('sisa', 'pcs', 2000, KOPI, 0).total).toBe(0);
  });
  it('mode pembulatan Per total: item tidak dibulatkan', () => {
    expect(calcPrice('semua', 'pcs', 2000, KOPI, 13, { rounding: 'total', direction: 'atas', defaultMode: 'sisa' }).total).toBe(23400);
  });
});

describe('retailRate', () => {
  it('berat tanpa paket di bawah 1 kg → harga dasar per kg', () => {
    expect(retailRate('kg', 30500, [{ size: 1000, price: 30000 }])).toEqual({ rate: 30.5, basis: null });
  });
});

describe('validatePackages', () => {
  it('kosong, 1 pcs, ukuran ganda, harga kosong', () => {
    expect(
      validatePackages('pcs', [
        { size: null, price: 1000 },
        { size: 1, price: 1000 },
        { size: 10, price: 18000 },
        { size: 10, price: null },
      ]),
    ).toEqual([
      { size: 'Isi ukuran paket.' },
      { size: 'Paket paling sedikit 2 pcs. 1 pcs sudah memakai Harga Jual.' },
      {},
      { size: 'Ukuran ini sudah ada di paket lain. Ubah ukurannya atau hapus salah satu.', price: 'Isi harga paket.' },
    ]);
  });
  it('berat: ukuran gram bebas, kecuali 1 kg (= Harga Jual)', () => {
    expect(validatePackages('kg', [{ size: 100, price: 3500 }])).toEqual([{}]);
    expect(validatePackages('kg', [{ size: 1000, price: 30000 }])).toEqual([{ size: '1 kg sudah memakai Harga Jual. Ubah ukurannya atau hapus paket ini.' }]);
  });
  it('completePackages: hanya yang lengkap, urut dari terkecil', () => {
    expect(completePackages('pcs', [{ size: 50, price: 85000 }, { size: null, price: 1 }, { size: 10, price: 18000 }])).toEqual([
      { size: 10, price: 18000 },
      { size: 50, price: 85000 },
    ]);
  });
});

describe('packageWarnings (§1.5: makin besar paket, makin murah per pcs / per kg; kalimat Log Q-70)', () => {
  const card = (unit: 'pcs' | 'kg', base: number, pkgs: PricePackage[]) => packageWarnings(unit, base, pkgs).map((w) => [w.pkg.size, richText(w.card)]);
  it('pcs: paket sama dengan harga eceran (Harga Jual) → diperingatkan', () => {
    expect(packageWarnings('pcs', 2000, [{ size: 10, price: 20000 }]).map((w) => [w.pkg, richText(w.card), richText(w.list)])).toEqual([
      [
        { size: 10, price: 20000 },
        'Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 10 pcs ini (Rp20.000) sama dengan beli 10 pcs dengan Harga Jual per pcs (10 × Rp2.000 = Rp20.000).',
        'Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 10 pcs (Rp20.000) sama dengan beli 10 pcs dengan Harga Jual per pcs (10 × Rp2.000 = Rp20.000).',
      ],
    ]);
    expect(packageWarnings('pcs', 2000, KOPI)).toEqual([]);
  });
  it('pcs: paket besar lebih mahal per pcs dari paket kecil → yang besar ditandai, jumlah dibandingkan sama', () => {
    expect(card('pcs', 2000, [{ size: 10, price: 18000 }, { size: 50, price: 95000 }])).toEqual([[50, 'Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 50 pcs ini (Rp95.000) lebih mahal dari beli 50 pcs dengan harga paket 10 pcs (5 × Rp18.000 = Rp90.000).']]);
    // Ukuran bukan kelipatan: dibandingkan di ukuran terbesar (25 pcs) dengan harga per pcs paket 10 (pemilik 02/11/2026)
    expect(card('pcs', 2000, [{ size: 10, price: 18000 }, { size: 25, price: 46000 }])).toEqual([[25, 'Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 25 pcs ini (Rp46.000) lebih mahal dari beli 25 pcs dengan harga paket 10 pcs (25 pcs × Rp1.800 = Rp45.000).']]);
    // Sama murah per pcs juga diperingatkan (pemilik 02/11/2026)
    expect(card('pcs', 2000, [{ size: 10, price: 18000 }, { size: 20, price: 36000 }])).toEqual([[20, 'Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 20 pcs ini (Rp36.000) sama dengan beli 20 pcs dengan harga paket 10 pcs (2 × Rp18.000 = Rp36.000).']]);
  });
  it('berat (contoh pemilik): ¼ kg Rp7.500 lebih murah per kg dari Harga Jual → paket kecil yang ditandai', () => {
    expect(card('kg', 30500, [{ size: 250, price: 7500 }])).toEqual([[250, 'Paket yang lebih kecil biasanya lebih mahal per kg, tetapi beli 1 kg dengan harga paket ¼ kg ini (4 × Rp7.500 = Rp30.000) lebih murah dari Harga Jual 1 kg (Rp30.500).']]);
  });
  it('berat (contoh pemilik): 5 kg Rp152.500 = 5 × Harga Jual → diperingatkan', () => {
    expect(card('kg', 30500, [{ size: 5000, price: 152500 }])).toEqual([[5000, 'Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 5 kg ini (Rp152.500) sama dengan beli 5 kg dengan Harga Jual per kg (5 × Rp30.500 = Rp152.500).']]);
    // Contoh Telur di spesifikasi (2 kg Rp61.000 = 2 × Harga Jual) ikut diperingatkan
    expect(card('kg', 30500, TELUR)).toEqual([[2000, 'Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 2 kg ini (Rp61.000) sama dengan beli 2 kg dengan Harga Jual per kg (2 × Rp30.500 = Rp61.000).']]);
  });
  it('contoh pemilik 02/11/2026: paket 2 kg Rp61.500 lebih mahal dari 2 × Harga Jual, aturan ditulis dulu', () => {
    expect(card('kg', 30500, [{ size: 2000, price: 61500 }])).toEqual([[2000, 'Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 2 kg ini (Rp61.500) lebih mahal dari beli 2 kg dengan Harga Jual per kg (2 × Rp30.500 = Rp61.000).']]);
  });
  it('laporan pemilik: paket 3 kg dibandingkan pada 3 kg, dengan Harga Jual maupun dengan paket 2 kg (bukan 6 kg)', () => {
    const B = 'Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 3 kg ini (Rp92.000) lebih mahal dari';
    // 2 kg ikut ditandai → 3 kg dibandingkan dengan Harga Jual saja
    expect(card('kg', 30500, [{ size: 2000, price: 61500 }, { size: 3000, price: 92000 }])).toContainEqual([3000, `${B} beli 3 kg dengan Harga Jual per kg (3 × Rp30.500 = Rp91.500).`]);
    // 2 kg benar → dibandingkan dengan paket 2 kg pada 3 kg (bukan kelipatan, jadi × harga per gram), lalu Harga Jual (Log Q-72)
    expect(card('kg', 30500, [{ size: 2000, price: 60500 }, { size: 3000, price: 92000 }])).toEqual([
      [3000, `${B}:\n• beli 3 kg dengan harga paket 2 kg (3.000 gram × Rp30,25 = Rp90.750)\n• beli 3 kg dengan Harga Jual per kg (3 × Rp30.500 = Rp91.500)`],
    ]);
  });
  it('dua pembanding, kata perbandingan berbeda → ditulis di tiap poin', () => {
    expect(card('kg', 30500, [{ size: 2000, price: 60500 }, { size: 3000, price: 91500 }])).toEqual([
      [
        3000,
        'Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 3 kg ini (Rp91.500):\n• lebih mahal dari beli 3 kg dengan harga paket 2 kg (3.000 gram × Rp30,25 = Rp90.750)\n• sama dengan beli 3 kg dengan Harga Jual per kg (3 × Rp30.500 = Rp91.500)',
      ],
    ]);
  });
  it('huruf tebal: paket yang diperiksa, kata perbandingan, kedua nominal (Log Q-72 pilihan C)', () => {
    const [w] = packageWarnings('kg', 30500, [{ size: 2000, price: 60500 }, { size: 3000, price: 92000 }]);
    const bold = (parts: { text: string; strong?: boolean }[]) => parts.filter((p) => p.strong).map((p) => p.text);
    expect(bold(w.card.lead)).toEqual(['paket 3 kg ini (Rp92.000) lebih mahal dari']);
    expect(w.card.items.map(bold)).toEqual([['Rp90.750'], ['Rp91.500']]);
    // Dialog simpan: tanpa "ini"
    expect(bold(w.list.lead)).toEqual(['paket 3 kg (Rp92.000) lebih mahal dari']);
    const [small] = packageWarnings('kg', 30500, [{ size: 250, price: 7500 }]);
    expect(bold(small.card.lead)).toEqual(['paket ¼ kg ini', 'Rp30.000', 'lebih murah dari', 'Rp30.500']);
  });
  it('berat: urutan benar tanpa peringatan; Harga Jual tidak pernah ditandai (terkunci)', () => {
    expect(card('kg', 30500, [{ size: 250, price: 8000 }, { size: 500, price: 15500 }, { size: 2000, price: 60000 }])).toEqual([]);
    expect(card('kg', 30500, [])).toEqual([]);
    expect(card('kg', 31500, [{ size: 250, price: 8000 }, { size: 500, price: 15500 }])).toEqual([[500, 'Paket yang lebih kecil biasanya lebih mahal per kg, tetapi beli 1 kg dengan harga paket ½ kg ini (2 × Rp15.500 = Rp31.000) lebih murah dari Harga Jual 1 kg (Rp31.500).']]);
  });
  it('satu salah ketik = satu peringatan, dibandingkan dengan harga terdekat ukurannya', () => {
    // Juga lebih murah dari Harga Jual → poin kedua (Log Q-72)
    expect(card('kg', 30500, [{ size: 250, price: 7500 }, { size: 500, price: 15500 }, { size: 2000, price: 60000 }])).toEqual([
      [
        250,
        'Paket yang lebih kecil biasanya lebih mahal per kg, tetapi dengan harga paket ¼ kg ini:\n• beli ½ kg (2 × Rp7.500 = Rp15.000) lebih murah dari paket ½ kg (Rp15.500)\n• beli 1 kg (4 × Rp7.500 = Rp30.000) lebih murah dari Harga Jual 1 kg (Rp30.500)',
      ],
    ]);
    // Tidak bertentangan dengan Harga Jual → satu kalimat (sama panjang: yang lebih besar yang ditandai)
    expect(card('kg', 30500, [{ size: 250, price: 7700 }, { size: 500, price: 15500 }])).toEqual([[500, 'Paket yang lebih besar biasanya lebih murah per kg, tetapi paket ½ kg ini (Rp15.500) lebih mahal dari beli ½ kg dengan harga paket ¼ kg (2 × Rp7.700 = Rp15.400).']]);
  });
  it('bukan kelipatan → ukuran terbesar × harga per gram (seperti baris Grosir)', () => {
    expect(card('kg', 30500, [{ size: 330, price: 10000 }])).toEqual([[330, 'Paket yang lebih kecil biasanya lebih mahal per kg, tetapi beli 1 kg dengan harga paket 330 gram ini (1.000 gram × ±Rp30,30 = ±Rp30.303,03) lebih murah dari Harga Jual 1 kg (Rp30.500).']]);
  });
});

describe('explainCalc (rincian kartu hasil, template pemilik 02/11/2026)', () => {
  // Contoh di template pemilik: Telur ¼ kg Rp8.000, ½ kg Rp15.500, Harga Jual Rp30.500/kg, 2 kg Rp60.500
  const DOC: PricePackage[] = [
    { size: 250, price: 8000 },
    { size: 500, price: 15500 },
    { size: 2000, price: 60500 },
  ];
  const explain = (mode: 'sisa' | 'semua', unit: 'pcs' | 'kg', base: number, pkgs: PricePackage[], qty: number) =>
    explainCalc(calcPrice(mode, unit, base, pkgs, qty), unit, base, pkgs);
  const telur = (mode: 'sisa' | 'semua', qty: number) => explain(mode, 'kg', 30500, DOC, qty);
  const SISA_ECERAN = 'Barang dihitung menggunakan harga paket terlebih dahulu. Jika ada sisa, sisanya menggunakan harga eceran berdasarkan harga per gram paket acuan.';
  const SATU_PAKET = 'Jumlah pembelian sama dengan ukuran paket, tanpa perhitungan sisa eceran.';
  const KOMBINASI = 'Jumlah pembelian dipenuhi menggunakan kombinasi paket utuh, tanpa perhitungan sisa eceran.';
  const GROSIR = 'Harga per gram dihitung dari paket acuan, lalu dikalikan dengan seluruh jumlah pembelian.';
  const GROSIR_PAS = 'Jumlah pembelian sama dengan ukuran paket. Harga paket digunakan secara langsung.';
  const ACUAN_SEPEREMPAT = { title: 'Harga acuan paket ¼ kg', label: 'Rp8.000 ÷ 250 gram', rate: 'Rp32/gram' };
  const item = (label: string, amount: number) => ({ kind: 'item', label, amount });
  const bulat = (amount: number) => ({ kind: 'ubah', label: 'Pembulatan', amount });

  it('Variasi 1 (100 gram): kedua cara memakai harga per gram paket ¼ kg', () => {
    expect(telur('sisa', 100)).toEqual({ description: SISA_ECERAN, reference: ACUAN_SEPEREMPAT, lines: [item('100 gram × Rp32', 3200), bulat(300)], total: 3500 });
    expect(telur('semua', 100)).toEqual({ description: GROSIR, reference: ACUAN_SEPEREMPAT, lines: [item('100 gram × Rp32', 3200), bulat(300)], total: 3500 });
  });
  it('Variasi 2, 4, 7, 10 (pas satu paket): harga paket langsung, tanpa acuan', () => {
    expect(telur('sisa', 250)).toEqual({ description: SATU_PAKET, reference: null, lines: [item('Paket ¼ kg', 8000)], total: 8000 });
    expect(telur('semua', 500)).toEqual({ description: GROSIR_PAS, reference: null, lines: [item('Paket ½ kg', 15500)], total: 15500 });
    expect(telur('sisa', 1000).lines).toEqual([item('Paket 1 kg', 30500)]);
    expect(telur('semua', 2000)).toEqual({ description: GROSIR_PAS, reference: null, lines: [item('Paket 2 kg', 60500)], total: 60500 });
  });
  it('Variasi 3 (350 gram): paket + sisa eceran / seluruhnya × harga per gram', () => {
    expect(telur('sisa', 350)).toEqual({ description: SISA_ECERAN, reference: ACUAN_SEPEREMPAT, lines: [item('Paket ¼ kg', 8000), item('Sisa 100 gram × Rp32', 3200), bulat(300)], total: 11500 });
    expect(telur('semua', 350).lines).toEqual([item('350 gram × Rp32', 11200), bulat(300)]);
  });
  // Rumus sisa tetap memakai harga per gram paket terkecil (spesifikasi E.2; pemilik 02/11/2026 memilih tidak diubah)
  it('Variasi 5 (600 gram): sisa eceran tetap dari paket terkecil, Grosir dari paket ½ kg', () => {
    expect(telur('sisa', 600).lines).toEqual([item('Paket ½ kg', 15500), item('Sisa 100 gram × Rp32', 3200), bulat(300)]);
    expect(telur('semua', 600)).toEqual({
      description: GROSIR,
      reference: { title: 'Harga acuan paket ½ kg', label: 'Rp15.500 ÷ 500 gram', rate: 'Rp31/gram' },
      lines: [item('600 gram × Rp31', 18600), bulat(400)],
      total: 19000,
    });
  });
  it('Variasi 6, 9, 11 (gabungan paket utuh): tanpa acuan dan tanpa sisa', () => {
    expect(telur('sisa', 750)).toEqual({ description: KOMBINASI, reference: null, lines: [item('Paket ½ kg', 15500), item('Paket ¼ kg', 8000)], total: 23500 });
    expect(telur('sisa', 1500).lines).toEqual([item('Paket 1 kg', 30500), item('Paket ½ kg', 15500)]);
    expect(telur('sisa', 2250).total).toBe(68500);
    expect(telur('semua', 750).lines).toEqual([item('750 gram × Rp31', 23250), bulat(250)]);
  });
  it('Variasi 8 dan 11: harga per gram pecahan ditulis dengan koma', () => {
    expect(telur('semua', 1100)).toEqual({
      description: GROSIR,
      reference: { title: 'Harga acuan paket 1 kg', label: 'Rp30.500 ÷ 1.000 gram', rate: 'Rp30,50/gram' },
      lines: [item('1.100 gram × Rp30,50', 33550), bulat(450)],
      total: 34000,
    });
    const e = telur('semua', 2250);
    expect(e.reference).toEqual({ title: 'Harga acuan paket 2 kg', label: 'Rp60.500 ÷ 2.000 gram', rate: 'Rp30,25/gram' });
    expect(e.lines).toEqual([item('2.250 gram × Rp30,25', 68062.5), bulat(437.5)]);
    expect(telur('sisa', 1100).lines).toEqual([item('Paket 1 kg', 30500), item('Sisa 100 gram × Rp32', 3200), bulat(300)]);
  });
  it('berat tanpa paket di bawah 1 kg: acuan Harga Jual sebagai paket 1 kg', () => {
    expect(explain('sisa', 'kg', 15000, [], 600)).toEqual({
      description: SISA_ECERAN,
      reference: { title: 'Harga acuan paket 1 kg', label: 'Rp15.000 ÷ 1.000 gram', rate: 'Rp15/gram' },
      lines: [item('600 gram × Rp15', 9000)],
      total: 9000,
    });
  });
  it('Kopi 49 pcs Sisa: paket, sisa Harga Jual per pcs (tanpa acuan), batas paket 50', () => {
    expect(explain('sisa', 'pcs', 2000, KOPI, 49)).toEqual({
      description: 'Barang dihitung menggunakan harga paket terlebih dahulu. Jika ada sisa, sisanya menggunakan harga eceran (Harga Jual per pcs).',
      reference: null,
      lines: [
        item('Paket 10 pcs: 4 × Rp18.000', 72000),
        item('Sisa 9 pcs × Rp2.000', 18000),
        { kind: 'ubah', label: 'Potongan', amount: -5000, note: potongan('Semua baris di atas berjumlah Rp90.000.', 'Ini lebih mahal dari paket 50 pcs (Rp85.000), jadi diberi potongan Rp5.000 supaya harganya sama dengan paket 50 pcs.') },
      ],
      total: 85000,
    });
  });
  it('Kopi 13 pcs Grosir: acuan paket 10 pcs per pcs + pembulatan', () => {
    expect(explain('semua', 'pcs', 2000, KOPI, 13)).toEqual({
      description: 'Harga per pcs dihitung dari paket acuan, lalu dikalikan dengan seluruh jumlah pembelian.',
      reference: { title: 'Harga acuan paket 10 pcs', label: 'Rp18.000 ÷ 10 pcs', rate: 'Rp1.800/pcs' },
      lines: [item('13 pcs × Rp1.800', 23400), bulat(100)],
      total: 23500,
    });
  });
  it('pcs Grosir di bawah paket terkecil / tanpa paket: Harga Jual per pcs, tanpa acuan', () => {
    expect(explain('semua', 'pcs', 2000, KOPI, 8)).toEqual({
      description: 'Jumlah pembelian belum mencapai paket terkecil, jadi seluruhnya menggunakan harga eceran (Harga Jual per pcs).',
      reference: null,
      lines: [item('8 pcs × Rp2.000', 16000)],
      total: 16000,
    });
    expect(explain('sisa', 'pcs', 2000, [], 8).description).toBe('Belum ada harga paket, jadi seluruh jumlah pembelian menggunakan harga eceran (Harga Jual per pcs).');
  });
  it('harga per satuan yang tidak habis dibagi ditulis perkiraan (±), rincian tetap pas dengan total', () => {
    const e = explain('semua', 'pcs', 2000, [{ size: 12, price: 20000 }], 13);
    expect(e.reference?.rate).toBe('±Rp1.666,67/pcs');
    expect(e.lines[0].label).toBe('13 pcs × ±Rp1.666,67');
    expect(e.lines.reduce((s, l) => s + l.amount, 0)).toBeCloseTo(e.total, 6);
  });
});

describe('explainCalc: baris paket dan keterangan paket yang sama (Log Q-70)', () => {
  const DOC: PricePackage[] = [
    { size: 250, price: 8000 },
    { size: 500, price: 15500 },
    { size: 2000, price: 60500 },
  ];
  it('satu jenis paket beberapa kali: "Paket 2 kg: 2 × Rp60.500", bukan "kombinasi"', () => {
    expect(explainCalc(calcPrice('sisa', 'kg', 30500, DOC, 4000), 'kg', 30500, DOC)).toEqual({
      description: 'Jumlah pembelian dipenuhi menggunakan beberapa paket utuh yang sama, tanpa perhitungan sisa eceran.',
      reference: null,
      lines: [{ kind: 'item', label: 'Paket 2 kg: 2 × Rp60.500', amount: 121000 }],
      total: 121000,
    });
  });
  it('batas seluruh jumlah: baris "Potongan" + penjelasan (Telur 490 gram, Log Q-72)', () => {
    const e = explainCalc(calcPrice('sisa', 'kg', 30500, DOC, 490), 'kg', 30500, DOC);
    expect(e.lines).toEqual([
      { kind: 'item', label: 'Paket ¼ kg', amount: 8000 },
      { kind: 'item', label: 'Sisa 240 gram × Rp32', amount: 7680 },
      { kind: 'ubah', label: 'Potongan', amount: -180, note: potongan('Semua baris di atas berjumlah Rp15.680.', 'Ini lebih mahal dari paket ½ kg (Rp15.500), jadi diberi potongan Rp180 supaya harganya sama dengan paket ½ kg.') },
    ]);
    expect(e.total).toBe(15500);
  });
  it('batas bertingkat digabung satu baris Potongan (Telur 1.990 gram → paket 2 kg)', () => {
    const e = explainCalc(calcPrice('sisa', 'kg', 30500, DOC, 1990), 'kg', 30500, DOC);
    expect(e.lines.at(-1)).toEqual({
      kind: 'ubah',
      label: 'Potongan',
      amount: -1180,
      note: potongan('Semua baris di atas berjumlah Rp61.680.', 'Ini lebih mahal dari paket 2 kg (Rp60.500), jadi diberi potongan Rp1.180 supaya harganya sama dengan paket 2 kg.'),
    });
  });
  it('batas bagian ujung berat: paket sekali tanpa (n×) (Telur 2.490 gram: ¼ kg + sisa 240 gram → ½ kg)', () => {
    const e = explainCalc(calcPrice('sisa', 'kg', 30500, DOC, 2490), 'kg', 30500, DOC);
    expect(e.lines.at(-1)?.note).toEqual(potongan('Paket ¼ kg + sisa 240 gram = 490 gram, harganya Rp15.680.', 'Ini lebih mahal dari paket ½ kg (Rp15.500), jadi diberi potongan Rp180 supaya harganya sama dengan paket ½ kg.'));
  });
});

describe('moreForSamePrice (Log Q-69: harganya sama dengan jumlah yang lebih banyak)', () => {
  const DOC: PricePackage[] = [
    { size: 250, price: 8000 },
    { size: 500, price: 15500 },
    { size: 2000, price: 60500 },
  ];
  const more = (mode: 'sisa' | 'semua', unit: 'pcs' | 'kg', base: number, pkgs: PricePackage[], qty: number) =>
    moreForSamePrice(calcPrice(mode, unit, base, pkgs, qty), unit, base, pkgs);
  it('contoh Q-69: 240 gram (dibulatkan) dan 490 gram (dibatasi), kedua cara hitung', () => {
    for (const mode of ['sisa', 'semua'] as const) {
      expect(more(mode, 'kg', 30500, DOC, 240)).toEqual({ qty: 250, qtyText: '¼ kg', extraText: '10 gram', total: 8000 });
      expect(more(mode, 'kg', 30500, DOC, 490)).toEqual({ qty: 500, qtyText: '½ kg', extraText: '10 gram', total: 15500 });
    }
  });
  it('sisa di belakang paket besar: 1.240 gram → 1¼ kg; Kopi 99 pcs → 100 pcs; Kopi 9 pcs → 10 pcs', () => {
    expect(more('sisa', 'kg', 30500, DOC, 1240)).toEqual({ qty: 1250, qtyText: '1¼ kg', extraText: '10 gram', total: 38500 });
    expect(more('sisa', 'pcs', 2000, KOPI, 99)).toEqual({ qty: 100, qtyText: '100 pcs', extraText: '1 pcs', total: 170000 });
    expect(more('sisa', 'pcs', 2000, KOPI, 9)).toEqual({ qty: 10, qtyText: '10 pcs', extraText: '1 pcs', total: 18000 });
  });
  it('tidak muncul bila jumlah lebih banyak memang lebih mahal', () => {
    expect(more('sisa', 'kg', 30500, DOC, 100)).toBeNull();
    expect(more('sisa', 'kg', 30500, DOC, 250)).toBeNull();
    expect(more('semua', 'kg', 30500, DOC, 600)).toBeNull();
    expect(more('sisa', 'pcs', 2000, KOPI, 8)).toBeNull();
    // Grosir 99 pcs: tidak ada paket yang lebih besar dari 99 pcs
    expect(more('semua', 'pcs', 2000, KOPI, 99)).toBeNull();
  });
});

describe('formatRupiahPecahan', () => {
  it('bulat, dua angka di belakang koma, perkiraan', () => {
    expect(formatRupiahPecahan(3200)).toBe('Rp3.200');
    expect(formatRupiahPecahan(30.5)).toBe('Rp30,50');
    expect(formatRupiahPecahan(68062.5)).toBe('Rp68.062,50');
    expect(formatRupiahPecahan(-437.5)).toBe('Rp437,50');
    expect(formatRupiahPecahan(10000 / 300)).toBe('±Rp33,33');
  });
});

describe('samePackages', () => {
  it('urutan tidak berpengaruh', () => {
    expect(samePackages(KOPI, [...KOPI].reverse())).toBe(true);
    expect(samePackages(KOPI, [{ size: 10, price: 18000 }])).toBe(false);
  });
});

/*
 * Penjelasan baris Potongan konsisten untuk SEMUA jumlah beli (permintaan pemilik 02/11/2026, Log Q-75): setiap kartu yang
 * kena batas paket punya tepat satu baris Potongan dengan salah satu dari dua bentuk (seluruh jumlah: "Semua baris / Baris di
 * atas berjumlah …"; bagian ujung: "Paket … (n×) + sisa … = …, harganya …"), angka-angkanya cocok dengan baris di atasnya,
 * dan tidak ada jumlah beli yang dibayar lebih mahal dari paket yang lebih besar. Diperiksa untuk beberapa susunan harga,
 * kedua cara hitung, dan tiga pengaturan pembulatan.
 */
describe('explainCalc: penjelasan Potongan sama untuk semua jumlah beli yang serupa (Log Q-75)', () => {
  const p = (size: number, price: number): PricePackage => ({ size, price });
  const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
  // `names`: nama paket di layar → ukurannya (pcs / gram), untuk membaca kembali bagian "Paket ¼ kg (2×)"
  const SETS: { title: string; unit: 'pcs' | 'kg'; base: number; pkgs: PricePackage[]; names: Record<string, number>; qtys: number[] }[] = [
    { title: 'Telur template', unit: 'kg', base: 30500, pkgs: [p(250, 8000), p(500, 15500), p(2000, 60500)], names: { '¼ kg': 250, '½ kg': 500, '1 kg': 1000, '2 kg': 2000 }, qtys: range(10, 6000, 10) },
    { title: 'Telur contoh layar', unit: 'kg', base: 30500, pkgs: [p(250, 8000), p(500, 15500), p(2000, 60000)], names: { '¼ kg': 250, '½ kg': 500, '1 kg': 1000, '2 kg': 2000 }, qtys: range(10, 6000, 10) },
    { title: 'Kopi', unit: 'pcs', base: 2000, pkgs: KOPI, names: { '10 pcs': 10, '50 pcs': 50 }, qtys: range(1, 300, 1) },
    // Bagian ujung tanpa sisa eceran, mis. 90 pcs = 50 + 4 × 10: 40 pcs (Rp76.000) lebih mahal dari paket 50 pcs (Rp75.000)
    { title: 'Kopi tanpa sisa di ujung', unit: 'pcs', base: 2000, pkgs: [p(10, 19000), p(50, 75000)], names: { '10 pcs': 10, '50 pcs': 50 }, qtys: range(1, 300, 1) },
    { title: 'Mie (3 paket)', unit: 'pcs', base: 3500, pkgs: [p(5, 16000), p(12, 38000), p(40, 120000)], names: { '5 pcs': 5, '12 pcs': 12, '40 pcs': 40 }, qtys: range(1, 200, 1) },
    { title: 'Beras (300 gram, harga per gram tidak bulat)', unit: 'kg', base: 32000, pkgs: [p(300, 10000)], names: { '300 gram': 300, '1 kg': 1000 }, qtys: range(10, 3000, 10) },
    { title: 'Gula (½ kg, 5 kg)', unit: 'kg', base: 15000, pkgs: [p(500, 7600), p(5000, 74000)], names: { '½ kg': 500, '1 kg': 1000, '5 kg': 5000 }, qtys: range(10, 12000, 10) },
  ];
  const SETTINGS = [
    { rounding: 'item', direction: 'atas', defaultMode: 'sisa' },
    { rounding: 'item', direction: 'terdekat', defaultMode: 'sisa' },
    { rounding: 'total', direction: 'atas', defaultMode: 'sisa' },
  ] as const;
  // "±Rp61.680,50" → 61680.5
  const rp = (t: string) => Number(t.replace('±', '').replace('Rp', '').split('.').join('').replace(',', '.'));

  it.each(SETS)('$title', ({ unit, base, pkgs, names, qtys }) => {
    const per = unit === 'pcs' ? 'pcs' : 'gram';
    const sorted = [...pkgs, p(unit === 'pcs' ? 1 : 1000, base)].sort((a, b) => a.size - b.size);
    const problems: string[] = [];
    let checked = 0;
    for (const settings of SETTINGS) {
      for (const mode of ['sisa', 'semua'] as const) {
        for (const qty of qtys) {
          const r = calcPrice(mode, unit, base, pkgs, qty, settings);
          const x = explainCalc(r, unit, base, pkgs);
          const at = `${mode} ${settings.rounding}/${settings.direction} ${qty} ${per}`;
          const fail = (why: string) => problems.push(`${at}: ${why}`);
          // Rincian selalu pas dengan total
          if (Math.abs(x.lines.reduce((s, l) => s + l.amount, 0) - x.total) > 1e-6) fail('rincian tidak pas dengan total');
          // Tidak ada jumlah beli yang lebih mahal dari paket yang lebih besar (sebelum pembulatan)
          for (const big of sorted) if (big.size > qty && r.beforeRounding > big.price) fail(`lebih mahal dari paket ${big.size}`);
          const cuts = x.lines.filter((l) => l.label === 'Potongan');
          if (!r.caps.length) {
            if (cuts.length) fail('ada Potongan tanpa batas');
            continue;
          }
          checked++;
          if (cuts.length !== 1) {
            fail(`${cuts.length} baris Potongan`);
            continue;
          }
          const cut = cuts[0];
          const items = x.lines.filter((l) => l.kind === 'item');
          // Urutan: semua baris harga, lalu Potongan, lalu (bila ada) Pembulatan
          if (x.lines.indexOf(cut) !== items.length) fail('Potongan tidak tepat di bawah baris harga');
          const note = cut.note ?? [];
          if (note.length !== 2 || !note[0].strong || note[1].strong) {
            fail('penjelasan bukan kalimat tebal + kalimat biasa');
            continue;
          }
          const outer = r.caps[r.caps.length - 1];
          const saving = -cut.amount;
          const second = note[1].text.match(/^ Ini lebih mahal dari paket (.+?) [(](Rp[0-9.]+)[)], jadi diberi potongan (Rp[0-9.]+) supaya harganya sama dengan paket (.+?)[.]$/);
          if (!second || second[1] !== second[4] || names[second[1]] !== outer.pkg.size || rp(second[2]) !== outer.pkg.price || rp(second[3]) !== saving) fail(`kalimat kedua salah: ${note[1].text}`);
          let shown: number;
          const head = note[0].text;
          if (outer.qty === qty) {
            // Bentuk 1: seluruh jumlah dibatasi
            const sum = items.reduce((s, l) => s + l.amount, 0);
            const expected = `${items.length > 1 ? 'Semua baris' : 'Baris'} di atas berjumlah ${formatRupiahPecahan(sum)}.`;
            if (head !== expected) fail(`bentuk 1 salah: "${head}", seharusnya "${expected}"`);
            shown = sum;
          } else {
            // Bentuk 2: hanya bagian ujung; bagian-bagiannya harus baris terakhir di atasnya, dibaca ulang dari teksnya
            const m = head.match(/^(.+?)(?: = ([0-9.]+) (?:pcs|gram))?, harganya (±?Rp[0-9.,]+)[.]$/);
            if (!m) {
              fail(`bentuk 2 tidak terbaca: "${head}"`);
              continue;
            }
            const parts = m[1].split(' + ');
            // Hanya kata pertama berhuruf besar
            if (parts.some((part, i) => (i === 0) !== /^[PS]/.test(part))) fail(`huruf besar tidak konsisten: "${head}"`);
            let total = 0;
            let multi = false;
            const order: number[] = [];
            for (const part of parts) {
              const pm = part.match(/^[Pp]aket (.+?)(?: [(]([0-9]+)×[)])?$/);
              const sm = part.match(/^[Ss]isa ([0-9.]+) (?:pcs|gram)$/);
              if (pm && names[pm[1]]) {
                const k = pm[2] ? Number(pm[2]) : 1;
                if (pm[2] && k < 2) fail(`"(${k}×)" untuk paket sekali`);
                multi ||= k > 1;
                total += k * names[pm[1]];
                const line = items.findIndex((l) => l.label === `Paket ${pm[1]}` || l.label.startsWith(`Paket ${pm[1]}: `));
                const count = line < 0 ? 0 : Number((items[line].label.split(': ')[1] ?? '1 ×').split(' ×')[0].split('.').join(''));
                if (line < 0 || k > count) fail(`bagian "${part}" tidak cocok dengan baris di atasnya`);
                order.push(line);
              } else if (sm && r.retail) {
                total += Number(sm[1].split('.').join(''));
                order.push(items.length - 1);
              } else fail(`bagian tidak dikenal: "${part}"`);
            }
            // Bagian ujung = baris paling bawah, urut seperti baris di atasnya
            if (order.some((o, i) => i > 0 && o <= order[i - 1]) || order[order.length - 1] !== items.length - 1) fail(`urutan bagian tidak sama dengan baris: "${head}"`);
            if (total !== outer.qty) fail(`jumlah bagian ${total} ≠ ${outer.qty}`);
            // "= 49 pcs" ditulis bila bagiannya lebih dari satu atau ada paket yang dipakai lebih dari sekali
            const wantTotal = parts.length > 1 || multi;
            if (!!m[2] !== wantTotal || (m[2] && Number(m[2].split('.').join('')) !== outer.qty)) fail(`"= jumlah" salah: "${head}"`);
            shown = rp(m[3]);
          }
          // Asal angkanya: harga bagian itu − potongan = harga paket pembatas (selisih pecahan rupiah dari harga per gram ≤ Rp1)
          if (!(shown > outer.pkg.price) || Math.abs(shown - saving - outer.pkg.price) >= 1) fail(`angka tidak cocok: ${formatRupiahPecahan(shown)} − Rp${saving} ≠ Rp${outer.pkg.price}`);
        }
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
    // Pastikan susunan ini memang punya kartu yang kena Potongan
    expect(checked).toBeGreaterThan(0);
  });
});
