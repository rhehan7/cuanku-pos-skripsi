import { buildDebtReceipt } from './bukti-hutang';
import { NOTA_FOOTER, notaText } from './nota';

// Contoh §2.7: Budi Santoso melunasi TRX-261009-0012 (sisa Rp37.500) lewat QRIS pada 15/10/2026 10:05
const receipt = {
  storeName: 'Toko Kelontong Pak Huri',
  footer: NOTA_FOOTER,
  paidAt: new Date(2026, 9, 15, 10, 5),
  customerName: 'Budi Santoso',
  payments: [{ number: 'TRX-261009-0012', transactionDate: new Date(2026, 9, 9, 17, 42), remainingBefore: 37500, amount: 37500, method: 'QRIS' as const }],
};

describe('Bukti Pembayaran Hutang (§2.7, T-19)', () => {
  it('contoh spesifikasi (lebar 31 seperti mockup; kepala rata tengah, pelanggan berlabel seperti nota Q-147)', () => {
    const text = notaText(buildDebtReceipt(receipt), 31);
    expect(text.map((l) => l.trim())).toEqual([
      'TOKO KELONTONG PAK HURI',
      'BUKTI PEMBAYARAN HUTANG',
      '15/10/2026 10:05',
      'Pelanggan: Budi Santoso',
      '-------------------------------',
      'TRX-261009-0012 (09/10/2026)',
      'Sisa sebelumnya        Rp37.500',
      'Dibayar (QRIS)         Rp37.500',
      'Sisa hutang                 Rp0',
      'STATUS: LUNAS',
      '-------------------------------',
      '',
      'Terima kasih telah berbelanja',
    ]);
  });

  it('bayar sebagian → Sisa hutang berkurang, STATUS: BELUM LUNAS', () => {
    const text = notaText(buildDebtReceipt({ ...receipt, payments: [{ ...receipt.payments[0], amount: 10000, method: 'TUNAI' }] }), 31);
    expect(text).toEqual(expect.arrayContaining(['Dibayar (Tunai)        Rp10.000', 'Sisa hutang            Rp27.500', 'STATUS: BELUM LUNAS']));
  });

  it('[Lunasi semua]: satu bagian per transaksi, dipisah garis', () => {
    const two = { ...receipt, payments: [receipt.payments[0], { number: 'TRX-261002-0007', transactionDate: new Date(2026, 9, 2), remainingBefore: 15000, amount: 15000, method: 'QRIS' as const }] };
    const text = notaText(buildDebtReceipt(two));
    expect(text.filter((l) => l.startsWith('TRX-'))).toEqual(['TRX-261009-0012 (09/10/2026)', 'TRX-261002-0007 (02/10/2026)']);
    expect(text.filter((l) => l === 'STATUS: LUNAS')).toHaveLength(2);
    expect(text.every((l) => l.length <= 32)).toBe(true);
  });
});
