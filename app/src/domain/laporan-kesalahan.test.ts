import { errorReportMessage, MAX_MESSAGE_LENGTH, nextSentIds, reportId, supportWhatsappUrl, unsentReports, type ErrorEntry } from './laporan-kesalahan';

const entry = (id: string | undefined, at: string, message = 'Gagal membaca produk'): ErrorEntry => ({ id, at, kind: 'halaman', where: '/p01', message });
const INFO = { storeName: 'Toko Pak Huri', appVersion: '1.0.0', deviceModel: 'Xiaomi Redmi 9T' };

describe('Kiriman otomatis ke CMS (Log Q-366)', () => {
  const a = entry('a', '2026-11-22T03:00:00.000Z');
  const b = entry('b', '2026-11-22T02:00:00.000Z');
  const lama = entry(undefined, '2026-11-20T01:00:00.000Z');

  it('catatan lama tanpa ID memakai waktunya sebagai ID', () => {
    expect(reportId(lama)).toBe('lama-2026-11-20T01:00:00.000Z');
    expect(reportId(a)).toBe('a');
  });

  it('hanya yang belum terkirim yang dikirim', () => {
    expect(unsentReports([a, b, lama], [])).toEqual([a, b, lama]);
    expect(unsentReports([a, b, lama], ['b', 'lama-2026-11-20T01:00:00.000Z'])).toEqual([a]);
    expect(unsentReports([a, b], ['a', 'b'])).toEqual([]);
  });

  it('daftar ID terkirim hanya berisi catatan yang masih ada (tidak membesar)', () => {
    // "x" sudah terbuang dari catatan (lebih dari 20 catatan) → ikut dibuang dari daftar terkirim
    expect(nextSentIds([a, b], ['x', 'b'], [a])).toEqual(['a', 'b']);
    expect(nextSentIds([a, b, lama], [], [lama])).toEqual(['lama-2026-11-20T01:00:00.000Z']);
  });
});

describe('Pesan WhatsApp [Kirim laporan kesalahan]', () => {
  it('identitas toko & HP, lalu kesalahan terbaru dulu', () => {
    const text = errorReportMessage([entry('a', '2026-11-22T03:05:00.000Z', 'Pesan A'), entry('b', '2026-11-21T03:05:00.000Z', 'Pesan B')], INFO);
    expect(text.startsWith('Laporan kesalahan Cuanku PoS\nToko: Toko Pak Huri\nHP: Xiaomi Redmi 9T · versi 1.0.0\nJumlah kesalahan tercatat: 2')).toBe(true);
    expect(text.indexOf('Pesan A')).toBeLessThan(text.indexOf('Pesan B'));
    expect(text).toContain('Halaman gagal tampil · halaman /p01');
  });

  it('HP belum diaktifkan dan versi tidak diketahui', () => {
    expect(errorReportMessage([], { storeName: null, appVersion: null, deviceModel: 'Browser (pratinjau)' })).toBe(
      'Laporan kesalahan Cuanku PoS\nToko: belum diaktifkan\nHP: Browser (pratinjau)\nJumlah kesalahan tercatat: 0',
    );
  });

  it('dibatasi panjangnya; sisa kesalahan lama disebut jumlahnya', () => {
    const log = Array.from({ length: 20 }, (_, i) => entry(String(i), '2026-11-22T03:05:00.000Z', 'x'.repeat(280)));
    const text = errorReportMessage(log, INFO);
    const shown = (text.match(/xxxxx+/g) ?? []).length;
    expect(text.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH + 80);
    expect(shown).toBeGreaterThan(0);
    expect(text).toContain(`(${20 - shown} kesalahan lebih lama tidak ditulis di sini.)`);
  });

  it('tautan wa.me: nomor tanpa + / 0 di depan, teks dikodekan', () => {
    expect(supportWhatsappUrl('+6281234567890', 'Halo & salam')).toBe('https://wa.me/6281234567890?text=Halo%20%26%20salam');
    expect(supportWhatsappUrl('081234567890', 'a')).toBe('https://wa.me/6281234567890?text=a');
  });
});
