import { cancelEffects, cancelReason, CANCEL_REASON_MAX } from './batal-transaksi';

describe('alasan pembatalan', () => {
  it('pilihan cepat disimpan apa adanya', () => {
    expect(cancelReason('Salah catat', '')).toBe('Salah catat');
    expect(cancelReason('Barang dikembalikan', 'teks diabaikan')).toBe('Barang dikembalikan');
  });

  it('Lainnya: teks yang diketik, atau "Lainnya" bila kosong', () => {
    expect(cancelReason('Lainnya', '  harga  keliru ')).toBe('harga keliru');
    expect(cancelReason('Lainnya', '   ')).toBe('Lainnya');
  });

  it('versi teks bebas: kosong → null (opsional), panjang dibatasi', () => {
    expect(cancelReason(null, '')).toBeNull();
    expect(cancelReason(null, 'Pembeli batal')).toBe('Pembeli batal');
    expect(cancelReason(null, 'x'.repeat(150))).toHaveLength(CANCEL_REASON_MAX);
  });
});

describe('akibat pembatalan (isi dialog)', () => {
  const base = { total: 57500, customerName: 'Budi Santoso', payments: [] };

  it('Tunai: uang kembali bila sudah diterima + tidak bisa diurungkan', () => {
    expect(cancelEffects({ ...base, paymentMethod: 'TUNAI' })).toEqual([
      'Transaksi ditandai Dibatalkan (tidak dihapus) dan keluar dari Penjualan dan Laporan. Stok barangnya dikembalikan.',
      'Bila uangnya sudah diterima, kembalikan Rp57.500 ke pembeli.',
      'Pembatalan tidak bisa diurungkan.',
    ]);
  });

  it('QRIS: dikembalikan lewat aplikasi merchant', () => {
    expect(cancelEffects({ ...base, paymentMethod: 'QRIS' })[1]).toBe('Bila uangnya sudah diterima, kembalikan Rp57.500 ke pembeli lewat aplikasi merchant QRIS (transfer balik).');
  });

  it('Hutang: DP + cicilan sah dikembalikan, sisa hutang dihapus; pembayaran dibatalkan tidak dihitung', () => {
    const lines = cancelEffects({
      ...base,
      paymentMethod: 'HUTANG',
      payments: [
        { amount: 20000, status: 'VALID' },
        { amount: 5000, status: 'VALID' },
        { amount: 9000, status: 'DIBATALKAN' },
      ],
    });
    expect(lines).toContain('Pembayaran Rp25.000 yang sudah diterima perlu dikembalikan ke pembeli.');
    expect(lines).toContain('Sisa hutang Rp32.500 dihapus dari daftar hutang Budi Santoso.');
  });

  it('Hutang tanpa pembayaran: hanya sisa hutang; sudah lunas: hanya pembayaran', () => {
    const open = cancelEffects({ ...base, paymentMethod: 'HUTANG' });
    expect(open.some((l) => l.startsWith('Pembayaran'))).toBe(false);
    expect(open).toContain('Sisa hutang Rp57.500 dihapus dari daftar hutang Budi Santoso.');
    const paid = cancelEffects({ ...base, paymentMethod: 'HUTANG', payments: [{ amount: 57500, status: 'VALID' }] });
    expect(paid.some((l) => l.startsWith('Sisa hutang'))).toBe(false);
    expect(paid).toContain('Pembayaran Rp57.500 yang sudah diterima perlu dikembalikan ke pembeli.');
  });
});
