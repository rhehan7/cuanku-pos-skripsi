import { ensurePrinterPermission, ensureScanPermission, isPrinterCandidate, mightBePrinter, PESAN_PRINTER, printer, printerAvailable, printerErrorCode, startScan } from './printer';

describe('printer (tanpa modul native: Expo Go / browser / test)', () => {
  it('tidak tersedia, dan setiap aksi menjelaskan alasannya (bukan error mentah)', async () => {
    expect(printerAvailable).toBe(false);
    expect(printer.connectedAddress()).toBeNull();
    await expect(printer.pairedDevices()).rejects.toMatchObject({ code: 'TIDAK_TERSEDIA', message: PESAN_PRINTER.TIDAK_TERSEDIA });
    await expect(ensurePrinterPermission()).rejects.toMatchObject({ code: 'TIDAK_TERSEDIA' });
    await expect(ensureScanPermission()).rejects.toMatchObject({ code: 'TIDAK_TERSEDIA' });
    await expect(startScan(() => {}, () => {})).rejects.toMatchObject({ code: 'TIDAK_TERSEDIA' });
  });
});

describe('isPrinterCandidate', () => {
  const base = { majorClass: 0x1f00, hasName: true, bleOnly: false };
  it('printer bernama tampil; tanpa nama, BLE saja, atau kelas bukan printer disembunyikan', () => {
    expect(isPrinterCandidate(base)).toBe(true);
    expect(isPrinterCandidate({ ...base, hasName: false })).toBe(false);
    expect(isPrinterCandidate({ ...base, bleOnly: true })).toBe(false);
    expect(isPrinterCandidate({ ...base, majorClass: 0x0400 })).toBe(false);
  });
});

describe('mightBePrinter', () => {
  it('earphone, HP, laptop, keyboard, jam disembunyikan; Imaging, tanpa kelas, dan kelas lain tetap tampil', () => {
    for (const c of [0x0100, 0x0200, 0x0400, 0x0500, 0x0700]) expect(mightBePrinter({ majorClass: c })).toBe(false);
    for (const c of [0x0600, 0x1f00, 0x0000, 0x0300]) expect(mightBePrinter({ majorClass: c })).toBe(true);
  });
});

describe('printerErrorCode', () => {
  it('kode dari modul Kotlin dikenali; selain itu LAINNYA', () => {
    expect(printerErrorCode({ code: 'TIDAK_MERESPONS', message: 'x' })).toBe('TIDAK_MERESPONS');
    expect(printerErrorCode({ code: 'ERR_ANEH' })).toBe('LAINNYA');
    expect(printerErrorCode(new Error('x'))).toBe('LAINNYA');
    expect(printerErrorCode(null)).toBe('LAINNYA');
  });

  it('setiap kode punya pesan yang menyebut langkah berikutnya', () => {
    for (const text of Object.values(PESAN_PRINTER)) expect(text.length).toBeGreaterThan(20);
  });
});
