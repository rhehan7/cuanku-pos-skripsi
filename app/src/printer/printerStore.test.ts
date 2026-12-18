/**
 * Alur printer T-11 tanpa printer asli: modul native diganti tiruan (jest.mock), penyimpanan HP diganti memori.
 * Yang diuji: printer diingat, [Cetak] menyambung dulu bila perlu, sambungan putus disambung ulang sekali, dan setiap
 * kegagalan berakhir dengan dialog yang menjelaskan (bukan diam).
 */
import type { NotaLine } from '@/domain/nota';
import { autoConnectPrinter, connectPrinter, getPrinterState, parsePaper, parseSavedPrinter, parseSpeed, printNota, resetPrinterStoreForTest, setPaper, setWriteSpeed } from './printerStore';

// jest.mock dipindah Babel ke atas import, jadi tiruan di bawah sudah terpasang saat printerStore dimuat
const mockStore = new Map<string, string>();
jest.mock('@/db/prefs', () => ({
  getPref: (k: string) => mockStore.get(k) ?? null,
  setPref: (k: string, v: string) => void mockStore.set(k, v),
}));

// Tiruan dibuat di dalam pabrik jest.mock (dijalankan sebelum baris lain di file ini), lalu diambil lewat requireMock
jest.mock('./printer', () => {
  const actual = jest.requireActual('./printer');
  const printer = {
    isEnabled: jest.fn(() => true),
    requestEnable: jest.fn(),
    connect: jest.fn(async (address: string) => ({ address, name: 'RPP02N' })),
    write: jest.fn(async (data: Uint8Array) => data.length),
    connectedAddress: jest.fn((): string | null => null),
  };
  return { ...actual, printerAvailable: true, printer, ensurePrinterPermission: jest.fn(async () => 'granted') };
});


type MockPrinterModule = {
  printer: Record<'isEnabled' | 'requestEnable' | 'connect' | 'write' | 'connectedAddress', jest.Mock>;
  ensurePrinterPermission: jest.Mock;
};
const { printer: mockNative, ensurePrinterPermission: mockPermission } = jest.requireMock<MockPrinterModule>('./printer');

const RPP = { address: '00:11:22:33:44:55', name: 'RPP02N' };
const LINES: NotaLine[] = [{ kind: 'row', left: 'TOKO', bold: true, center: true }];
const err = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
  mockNative.isEnabled.mockReturnValue(true);
  mockPermission.mockResolvedValue('granted');
  resetPrinterStoreForTest();
});

describe('penyimpanan', () => {
  it('printer terakhir dan lebar kertas: isi rusak → bawaan, bukan error', () => {
    expect(parseSavedPrinter(null)).toBeNull();
    expect(parseSavedPrinter('{rusak')).toBeNull();
    expect(parseSavedPrinter('{"address":"","name":"x"}')).toBeNull();
    expect(parseSavedPrinter(JSON.stringify(RPP))).toEqual(RPP);
    expect(parsePaper(null)).toBe(58);
    expect(parsePaper('80')).toBe(80);
    expect(parsePaper('100')).toBe(58);
  });

  it('lebar kertas disimpan dan dibaca lagi saat aplikasi dibuka ulang', () => {
    setPaper(80);
    resetPrinterStoreForTest();
    expect(getPrinterState().paper).toBe(80);
  });
});

describe('sambung', () => {
  it('berhasil → tersambung dan printer diingat', async () => {
    expect(await connectPrinter(RPP)).toBe(true);
    expect(getPrinterState()).toMatchObject({ status: 'tersambung', saved: RPP, dialog: null });
    resetPrinterStoreForTest();
    expect(getPrinterState().saved).toEqual(RPP);
  });

  it('printer tidak merespons → status belum + dialog dengan [Coba Lagi]', async () => {
    mockNative.connect.mockRejectedValueOnce(err('TIDAK_MERESPONS'));
    expect(await connectPrinter(RPP)).toBe(false);
    const s = getPrinterState();
    expect(s.status).toBe('belum');
    expect(s.dialog).toMatchObject({ kind: 'error', title: 'Printer tidak merespons' });
    expect(s.dialog?.kind === 'error' && s.dialog.retry).toBeInstanceOf(Function);
  });

  it('izin ditolak permanen → dialog dengan tombol ke Pengaturan, tanpa mencoba menyambung', async () => {
    mockPermission.mockResolvedValueOnce('blocked');
    expect(await connectPrinter(RPP)).toBe(false);
    expect(getPrinterState().dialog).toMatchObject({ kind: 'error', openSettings: true });
    expect(mockNative.connect).not.toHaveBeenCalled();
  });

  it('otomatis saat nota dibuka: diam-diam, tanpa dialog, dan tidak meminta Bluetooth dinyalakan', async () => {
    mockStore.set('printer.terakhir', JSON.stringify(RPP));
    mockNative.isEnabled.mockReturnValue(false);
    autoConnectPrinter();
    expect(mockNative.requestEnable).not.toHaveBeenCalled();
    expect(mockNative.connect).not.toHaveBeenCalled();
    mockNative.isEnabled.mockReturnValue(true);
    mockNative.connect.mockRejectedValueOnce(err('TIDAK_MERESPONS'));
    autoConnectPrinter();
    await new Promise((r) => setTimeout(r, 0));
    expect(getPrinterState()).toMatchObject({ status: 'belum', dialog: null });
  });

  it('otomatis: sudah tersambung di modul (mis. dari halaman lain) → langsung tersambung tanpa menyambung ulang', () => {
    mockStore.set('printer.terakhir', JSON.stringify(RPP));
    mockNative.connectedAddress.mockReturnValueOnce(RPP.address);
    autoConnectPrinter();
    expect(getPrinterState().status).toBe('tersambung');
    expect(mockNative.connect).not.toHaveBeenCalled();
  });
});

describe('cetak', () => {
  it('belum pernah memilih printer → tidak mencetak', async () => {
    expect(await printNota(LINES)).toBe(false);
    expect(mockNative.write).not.toHaveBeenCalled();
  });

  it('printer diingat tetapi belum tersambung → sambung dulu, lalu cetak (sekali tekan)', async () => {
    mockStore.set('printer.terakhir', JSON.stringify(RPP));
    expect(await printNota(LINES)).toBe(true);
    expect(mockNative.connect).toHaveBeenCalledTimes(1);
    expect(mockNative.write).toHaveBeenCalledTimes(1);
    expect(getPrinterState()).toMatchObject({ status: 'tersambung', printing: false });
  });

  it('sambungan ternyata putus (printer sempat mati) → sambung ulang sekali dan kirim lagi', async () => {
    await connectPrinter(RPP);
    mockNative.write.mockRejectedValueOnce(err('TERPUTUS'));
    expect(await printNota(LINES)).toBe(true);
    expect(mockNative.connect).toHaveBeenCalledTimes(2);
    expect(mockNative.write).toHaveBeenCalledTimes(2);
    expect(getPrinterState().status).toBe('tersambung');
  });

  it('sambung ulang juga gagal → status belum + dialog dengan [Coba Lagi]', async () => {
    await connectPrinter(RPP);
    mockNative.write.mockRejectedValueOnce(err('TERPUTUS'));
    mockNative.connect.mockRejectedValueOnce(err('TIDAK_MERESPONS'));
    expect(await printNota(LINES)).toBe(false);
    const s = getPrinterState();
    expect(s).toMatchObject({ status: 'belum', printing: false, dialog: { kind: 'error', title: 'Printer tidak merespons' } });
  });

  it('kecepatan kirim yang dipilih dipakai saat mencetak dan diingat (bawaan normal; isi rusak → normal)', async () => {
    expect(parseSpeed(null)).toBe('normal');
    expect(parseSpeed('kilat')).toBe('normal');
    await connectPrinter(RPP);
    await printNota(LINES);
    expect(mockNative.write.mock.calls[0][1]).toBe('normal');
    setWriteSpeed('sangat-lambat');
    resetPrinterStoreForTest();
    await printNota(LINES);
    expect(mockNative.write.mock.calls[1][1]).toBe('sangat-lambat');
  });

  it('nota disusun sesuai lebar kertas yang dipilih', async () => {
    await connectPrinter(RPP);
    setPaper(80);
    await printNota([{ kind: 'rule' }]);
    const sent = String.fromCharCode(...(mockNative.write.mock.calls[0][0] as Uint8Array));
    expect(sent).toContain('-'.repeat(48));
  });
});
