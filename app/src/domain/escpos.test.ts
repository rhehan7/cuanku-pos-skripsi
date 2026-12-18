import { encodeNota, encodeSample, EscPos, PAPER, printableText, testImage, unprintableNotaChars } from './escpos';
import { buildNota, notaLayout, notaText, NOTA_FOOTER, type NotaTransaction } from './nota';

const opt = { storeName: 'Toko Kelontong Pak Huri', footer: NOTA_FOOTER, showSavings: true };
const sale: NotaTransaction = {
  number: 'TRX-261009-0012',
  createdAt: new Date(2026, 9, 9, 17, 42),
  customer: null,
  status: 'VALID',
  paymentMethod: 'TUNAI',
  subtotal: 42000,
  extraDiscount: 2000,
  totalRounding: 0,
  total: 40000,
  discount: 2500,
  cashReceived: 50000,
  changeAmount: 10000,
  items: [
    { productName: 'Kopi ABC', unit: 'pcs', qty: 13, isCustomPrice: true, normalPrice: 26000, calcPrice: 23500, finalPrice: 23000, itemDiscount: 500 },
    { productName: 'Telur Ayam', unit: 'kg', qty: 600, isCustomPrice: false, normalPrice: 19500, calcPrice: 19000, finalPrice: 19000, itemDiscount: 0 },
  ],
  payments: [],
};
const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes);

describe('printableText', () => {
  it('tanda baca diganti padanannya, aksen dibuang, jumlah huruf tetap', () => {
    expect(printableText('−Rp500')).toBe('-Rp500');
    expect(printableText('Café “Enak”…')).toBe('Cafe "Enak".');
    expect(printableText('Ñasi Goreng')).toBe('Nasi Goreng');
  });

  it('huruf tanpa padanan (emoji, huruf non-Latin) → "?" satu per huruf', () => {
    expect(printableText('Kopi ☕')).toBe('Kopi ?');
    expect(printableText('茶')).toBe('?');
  });
});

describe('Lebar kertas (Log Q-187)', () => {
  it('58 mm = 32 kolom / 384 titik, 80 mm = 48 kolom / 576 titik', () => {
    expect(PAPER[58]).toEqual({ cols: 32, dots: 384 });
    expect(PAPER[80]).toEqual({ cols: 48, dots: 576 });
  });

  it('80 mm: setiap baris paling lebar 48 kolom, angka rata kanan di kolom 48', () => {
    const text = notaText(buildNota(sale, opt), PAPER[80].cols);
    expect(Math.max(...text.map((l) => l.length))).toBe(48);
    expect(text).toContain(`TOTAL${' '.repeat(48 - 5 - 'Rp40.000'.length)}Rp40.000`);
    // Di 48 kolom tanggal + nomor transaksi muat sebaris
    expect(text[1]).toBe(`09/10/2026 17:42${' '.repeat(48 - 16 - 15)}TRX-261009-0012`);
  });

  it('tebal hanya nama toko, TOTAL, ANDA HEMAT', () => {
    const bold = notaLayout(buildNota(sale, opt), 32)
      .filter((l) => l.bold)
      .map((l) => l.text.trim().split(/\s{2,}/)[0]);
    expect(bold).toEqual(['TOKO KELONTONG PAK HURI', 'TOTAL', 'ANDA HEMAT']);
  });
});

describe('encodeNota', () => {
  it('diawali ESC @, tebal dinyalakan/dimatikan tepat di baris tebal, diakhiri maju 4 baris + potong', () => {
    const bytes = encodeNota(buildNota(sale, opt), 58);
    const s = ascii(bytes);
    expect(s.startsWith('\x1b@\x1bE\x01')).toBe(true);
    expect(s).toContain('\x1bE\x01TOTAL');
    expect(s).toContain('Rp40.000\n\x1bE\x00Bayar');
    expect(s.endsWith('\x1bd\x04\x1dVB\x00')).toBe(true);
  });

  it('isi teks = tata letak nota yang sama dengan pratinjau, hanya huruf ASCII', () => {
    const s = ascii(encodeNota(buildNota(sale, opt), 58)).replace(/\x1b(@|E[\x00\x01]|d.)|\x1dVB\x00/g, '');
    expect(s.split('\n').slice(0, -1)).toEqual(notaText(buildNota(sale, opt)).map(printableText));
    expect([...s].every((c) => c === '\n' || (c >= ' ' && c <= '~'))).toBe(true);
  });
});

describe('Gambar raster (GS v 0)', () => {
  it('header benar: lebar dalam byte, tinggi dalam baris; bit 7 = titik paling kiri', () => {
    const bytes = new EscPos().image({ width: 16, height: 2, pixel: (x) => x === 0 || x === 15 }).bytes();
    expect([...bytes.slice(0, 8)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 2, 0]);
    expect([...bytes.slice(8)]).toEqual([0x80, 0x01, 0x80, 0x01]);
  });

  it('gambar tinggi dikirim per potongan maksimal 128 baris', () => {
    const bytes = new EscPos().image({ width: 8, height: 300, pixel: () => true }).bytes();
    const headers = [...bytes].reduce<number[]>((at, b, i) => (b === 0x1d && bytes[i + 1] === 0x76 ? [...at, i] : at), []);
    expect(headers).toHaveLength(3);
    expect(bytes.length).toBe(3 * 8 + 300);
  });

  it('gambar uji selebar area cetak, bingkai di tepi kiri dan kanan', () => {
    const img = testImage(80);
    expect(img.width).toBe(576);
    expect(img.pixel(0, 30) && img.pixel(575, 30)).toBe(true);
    expect(img.pixel(100, 30)).toBe(false);
  });
});

describe('[Cetak contoh] (Log Q-188)', () => {
  it('memuat nama toko, keterangan lebar kertas, dan gambar uji', () => {
    const s = ascii(encodeSample({ storeName: 'Toko Kelontong Pak Huri', footer: NOTA_FOOTER, showSavings: true }, 80, new Date(2026, 10, 10, 9, 5)));
    expect(s).toContain('TOKO KELONTONG PAK HURI');
    expect(s).toContain('10/11/2026 09:05');
    expect(s).toContain('Cetak contoh - kertas 80 mm');
    // Header gambar 576 titik = 72 byte per baris
    expect(s).toContain('\x1dv0\x00\x48\x00');
  });
});

describe('Nama toko & teks penutup nota yang tercetak "?" (audit menyeluruh 10/12/2026)', () => {
  it('emoji, pecahan, huruf non-Latin ditandai; tanda baca yang punya padanan dan huruf beraksen boleh', () => {
    expect(unprintableNotaChars('Toko Pak Huri')).toEqual([]);
    expect(unprintableNotaChars('Terima kasih! Café · “Murah”')).toEqual([]);
    expect(unprintableNotaChars('Toko ✨ Murah ✨ ½ kg')).toEqual(['✨', '½']);
    expect(unprintableNotaChars('Apa kabar?')).toEqual([]);
  });
});
