/**
 * Perintah printer thermal ESC/POS (spesifikasi §2.7 "Printer yang didukung", Log Q-187, Q-188). Murni tanpa UI dan tanpa
 * Bluetooth: hasilnya deretan byte yang dikirim modul printer apa adanya.
 *
 * Hanya perintah dasar yang didukung hampir semua printer struk murah (inisialisasi, tebal, maju kertas, potong, gambar
 * raster). Logo/QR dicetak sebagai gambar, bukan perintah QR khusus yang tidak didukung semua printer. Teks dibatasi ke
 * huruf ASCII karena halaman kode (code page) printer berbeda-beda: huruf lain diganti padanan satu huruf supaya kolom
 * nota tetap lurus.
 */
import { buildNota, notaLayout, type NotaLine, type NotaOptions, type NotaTransaction } from './nota';

/** Lebar kertas yang bisa dipilih (Log Q-187). */
export type PaperWidth = 58 | 80;
export const PAPER_WIDTHS: readonly PaperWidth[] = [58, 80];
export const DEFAULT_PAPER: PaperWidth = 58;

/**
 * Kolom huruf standar (Font A, 12 titik) dan lebar area cetak dalam titik (203 dpi ≈ 8 titik/mm). Kertas 58 mm area
 * cetaknya ±48 mm, kertas 80 mm ±72 mm; sisanya pinggiran kosong di kiri-kanan.
 */
export const PAPER: Record<PaperWidth, { cols: number; dots: number }> = {
  58: { cols: 32, dots: 384 },
  80: { cols: 48, dots: 576 },
};

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Padanan satu huruf untuk tanda baca yang sering muncul (jumlah huruf tetap, jadi kolom tidak bergeser). */
const ASCII_LOOKALIKE: Record<string, string> = {
  '−': '-',
  '–': '-',
  '—': '-',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '…': '.',
  '×': 'x',
  '·': '-',
  '•': '*',
  ' ': ' ',
};

/**
 * Teks yang aman dicetak: tanda baca diganti padanannya, huruf beraksen dibuang aksennya (é → e), selain itu "?".
 * Satu huruf masuk = satu huruf keluar, supaya tata letak nota yang sudah dihitung per kolom tetap lurus.
 */
export function printableText(text: string): string {
  let out = '';
  for (const char of text) {
    const mapped = ASCII_LOOKALIKE[char] ?? char;
    // NFD memisahkan huruf dasar dan tanda aksennya (U+0300–U+036F); aksennya dibuang
    const base = mapped.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += base.length === 1 && base >= ' ' && base <= '~' ? base : '?';
  }
  return out;
}

/**
 * Karakter teks bebas (nama toko, teks penutup nota) yang tercetak "?" di printer thermal, masing-masing sekali. Nama produk,
 * kategori, dan pelanggan sudah dibatasi sejak diketik (Log Q-57); dua teks nota ini dulu belum (audit menyeluruh 10/12/2026):
 * emoji, ½, atau huruf non-Latin tercetak "?" dan membuat tulisan rata tengah bergeser.
 */
export function unprintableNotaChars(text: string): string[] {
  return [...new Set([...text].filter((char) => printableText(char) === '?' && char !== '?'))];
}

/** Gambar hitam-putih 1 bit: `pixel(x, y)` true = titik hitam. Lebar sebaiknya kelipatan 8. */
export interface MonoImage {
  width: number;
  height: number;
  pixel: (x: number, y: number) => boolean;
}

/** Penyusun perintah ESC/POS. */
export class EscPos {
  private readonly out: number[] = [];

  /** ESC @: kembalikan printer ke keadaan awal (huruf normal, rata kiri). */
  init(): this {
    this.out.push(ESC, 0x40);
    return this;
  }

  /** ESC E n: huruf tebal nyala/mati. */
  bold(enabled: boolean): this {
    this.out.push(ESC, 0x45, enabled ? 1 : 0);
    return this;
  }

  /** ESC a n: perataan (dipakai untuk gambar; teks nota sudah diratakan dengan spasi). */
  align(where: 'left' | 'center'): this {
    this.out.push(ESC, 0x61, where === 'center' ? 1 : 0);
    return this;
  }

  /** Satu baris teks diakhiri ganti baris. */
  line(text: string): this {
    for (const char of printableText(text)) this.out.push(char.charCodeAt(0));
    this.out.push(LF);
    return this;
  }

  /** ESC d n: maju n baris (supaya nota melewati gerigi sobek printer). */
  feed(lines: number): this {
    this.out.push(ESC, 0x64, Math.max(0, Math.min(255, lines)));
    return this;
  }

  /** GS V 66 0: potong kertas (printer tanpa pisau, seperti printer portabel, mengabaikannya). */
  cut(): this {
    this.out.push(GS, 0x56, 66, 0);
    return this;
  }

  /**
   * GS v 0: gambar raster. Dikirim per potongan maksimal 128 baris titik, karena sebagian printer murah gagal atau
   * mencetak sampah bila satu gambar terlalu tinggi untuk memorinya.
   */
  image(img: MonoImage): this {
    const bytesPerRow = Math.ceil(img.width / 8);
    for (let top = 0; top < img.height; top += 128) {
      const rows = Math.min(128, img.height - top);
      this.out.push(GS, 0x76, 0x30, 0, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8);
      for (let pixelY = top; pixelY < top + rows; pixelY++) {
        for (let b = 0; b < bytesPerRow; b++) {
          let byte = 0;
          // Bit paling kiri = titik paling kiri (bit 7)
          for (let bit = 0; bit < 8; bit++) {
            const pixelX = b * 8 + bit;
            if (pixelX < img.width && img.pixel(pixelX, pixelY)) byte |= 0x80 >> bit;
          }
          this.out.push(byte);
        }
      }
    }
    return this;
  }

  bytes(): Uint8Array {
    return Uint8Array.from(this.out);
  }
}

/** Tulis baris nota sesuai lebar kertas; perintah tebal hanya dikirim saat berganti (tebal ↔ biasa). */
function writeNota(escPos: EscPos, lines: readonly NotaLine[], paper: PaperWidth): EscPos {
  let bold = false;
  for (const layoutLine of notaLayout(lines, PAPER[paper].cols)) {
    if (layoutLine.bold !== bold) escPos.bold((bold = layoutLine.bold));
    escPos.line(layoutLine.text);
  }
  return bold ? escPos.bold(false) : escPos;
}

/** Nota siap cetak: tata letak per lebar kertas, lalu maju kertas dan potong. */
export function encodeNota(lines: readonly NotaLine[], paper: PaperWidth): Uint8Array {
  return writeNota(new EscPos().init(), lines, paper).feed(4).cut().bytes();
}

/**
 * Gambar uji selebar area cetak: bingkai 2 titik + garis silang. Bila bingkai kiri/kanan terpotong, lebar kertas yang
 * dipilih lebih besar dari kertas sebenarnya; bila garisnya patah-patah, data gambar tidak sampai utuh.
 */
export function testImage(paper: PaperWidth, height = 64): MonoImage {
  const width = PAPER[paper].dots;
  return {
    width,
    height,
    pixel: (x, y) => x < 2 || x >= width - 2 || y < 2 || y >= height - 2 || Math.abs(x * height - y * width) < width * 2 || Math.abs((width - 1 - x) * height - y * width) < width * 2,
  };
}

/** Transaksi contoh untuk [Cetak contoh]: memuat barang pcs + berat, harga eceran, diskon, dan Kembalian. */
const SAMPLE_SALE: NotaTransaction = {
  number: 'CONTOH-0001',
  createdAt: new Date(2026, 0, 1, 8, 0),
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
    { productName: 'Kopi Bubuk Sachet', unit: 'pcs', qty: 13, isCustomPrice: true, normalPrice: 26000, calcPrice: 23500, finalPrice: 23000, itemDiscount: 500 },
    { productName: 'Telur Ayam', unit: 'kg', qty: 600, isCustomPrice: false, normalPrice: 19500, calcPrice: 19000, finalPrice: 19000, itemDiscount: 0 },
  ],
  payments: [],
};

/**
 * [Cetak contoh] (Log Q-188): nota contoh dengan tata letak sungguhan + gambar uji, supaya pemilik bisa memastikan
 * tulisan rapi, tebal terbaca, dan lebar kertas yang dipilih benar sebelum melayani pembeli.
 */
export function encodeSample(opt: NotaOptions, paper: PaperWidth, now: Date): Uint8Array {
  const lines = buildNota({ ...SAMPLE_SALE, createdAt: now }, opt);
  const escPos = writeNota(new EscPos().init(), lines, paper);
  escPos.line('').line(`Cetak contoh - kertas ${paper} mm`).align('center').image(testImage(paper)).align('left');
  return escPos.feed(4).cut().bytes();
}
