import type { Product } from './produk';
import { isDigitsOnly, sameBarcode, scanOutcome } from './scan';

const p = (over: Partial<Product>): Product => ({ id: 'x', name: 'X', category: 'Minuman', unit: 'pcs', price: 1000, stock: 10, minStock: 0, ...over });
const kopi = p({ id: 'kopi', name: 'Kopi ABC Susu', barcode: '8991002101234', stock: 25 });
const indomie = p({ id: 'indomie', name: 'Indomie Goreng', barcode: '089686010947', stock: 0 });
const telur = p({ id: 'telur', name: 'Telur Ayam', unit: 'kg', barcode: '2000000000017', stock: 4500 });
const tanpa = p({ id: 'gula', name: 'Gula', barcode: undefined });
const products = [kopi, indomie, telur, tanpa];

describe('Scan barcode (T-02, §2.1)', () => {
  it('barcode dikenal dan belum di keranjang → Isi Jumlah', () => {
    expect(scanOutcome(products, '8991002101234', [])).toEqual({ kind: 'open', product: kopi });
    // Spasi di depan/belakang dari pembaca diabaikan
    expect(scanOutcome(products, ' 8991002101234\n', []).kind).toBe('open');
  });

  it('barcode tidak terdaftar / kosong → Barcode Tidak Dikenal', () => {
    expect(scanOutcome(products, '8991234567890', [])).toEqual({ kind: 'unknown', code: '8991234567890' });
    expect(scanOutcome(products, '', []).kind).toBe('unknown');
  });

  it('produk habis tidak bisa dijual', () => {
    expect(scanOutcome(products, '089686010947', [])).toEqual({ kind: 'out', product: indomie });
  });

  it('sudah di keranjang: pcs ditambah 1, berat tidak ditambah otomatis', () => {
    const cart = [
      { productId: 'kopi', qty: 2, mode: 'sisa' as const },
      { productId: 'telur', qty: 1250, mode: 'sisa' as const },
    ];
    expect(scanOutcome(products, '8991002101234', cart)).toEqual({ kind: 'inCart', product: kopi, qty: 2, added: 1 });
    expect(scanOutcome(products, '2000000000017', cart)).toEqual({ kind: 'inCart', product: telur, qty: 1250, added: 0 });
  });

  it('UPC-A (12 angka) dan EAN-13 berawalan 0 dianggap barcode yang sama', () => {
    expect(sameBarcode('089686010947', '0089686010947')).toBe(true);
    expect(sameBarcode('0089686010947', '089686010947')).toBe(true);
    expect(sameBarcode('089686010947', '189686010947')).toBe(false);
    expect(sameBarcode('12345', '012345')).toBe(false);
    expect(scanOutcome(products, '0089686010947', []).kind).toBe('out');
  });

  it('barcode untuk produk hanya angka', () => {
    expect(isDigitsOnly('8991002101234')).toBe(true);
    expect(isDigitsOnly('ABC-123')).toBe(false);
    expect(isDigitsOnly('')).toBe(false);
  });
});
