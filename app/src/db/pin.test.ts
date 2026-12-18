/**
 * Penyimpanan PIN pemilik di HP (`db/pin.ts`, Log Q-172, Q-179) dengan tiruan penyimpanan aman di memori, SHA-256 Node,
 * dan jam monoton yang bisa diatur, supaya lapisan yang berjalan di HP teruji tanpa HP: sidik bergaram, kunci tersimpan
 * dan tidak bisa diakali jam HP, "diingat" hanya di memori + [Kunci sekarang], atur ulang CMS.
 */
// SHA-256 Node (tipe Node tidak dipasang di aplikasi, jadi ditulis sendiri seperlunya)
type Sha = { createHash: (alg: string) => { update: (t: string) => { digest: (enc: string) => string } }; randomUUID: () => string };
const sha256 = (text: string) => jest.requireActual<Sha>('crypto').createHash('sha256').update(text).digest('hex');

// Nama berawalan `mock`: syarat Jest untuk variabel yang dipakai di dalam tiruan modul
const mockSecure = new Map<string, string>();
jest.mock('./pin-store', () => ({
  secureGet: (k: string) => mockSecure.get(k) || null,
  secureSet: (k: string, v: string) => mockSecure.set(k, v),
  secureRemove: (k: string) => mockSecure.delete(k),
}));
jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual<Sha>('crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    randomUUID: () => nodeCrypto.randomUUID(),
    digestStringAsync: async (_alg: string, text: string) => nodeCrypto.createHash('sha256').update(text).digest('hex'),
  };
});
// Pendengar keadaan aplikasi disimpan di globalThis: modul PIN dimuat lebih dulu daripada isi file tes ini
jest.mock('react-native', () => ({
  AppState: { addEventListener: (_e: string, fn: (s: string) => void) => ((globalThis as { __appState?: (s: string) => void }).__appState = fn) },
}));
const leaveApp = () => (globalThis as { __appState?: (s: string) => void }).__appState?.('background');

// Jam monoton tiruan (performance.now) dan jam HP (Date.now) diatur terpisah
let monoNow = 0;
jest.spyOn(globalThis.performance, 'now').mockImplementation(() => monoNow);

// eslint-disable-next-line import/first -- modul dimuat sesudah tiruan di atas terpasang
import { applyPinReset, checkPin, lockNow, pinEnabled, pinLockLeft, pinNeeded, pinStatus, rememberLeft, removePin, sameDigest, savePin, setPinRemember, subscribeRemember } from './pin';

const PIN = '481920';

beforeEach(() => {
  mockSecure.clear();
  monoNow = 0;
  removePin();
});

describe('PIN pemilik di HP', () => {
  it('bawaan mati; setelah dibuat menyala, hanya sidik bergaram yang tersimpan, status untuk CMS', async () => {
    expect(pinEnabled()).toBe(false);
    expect(pinNeeded()).toBe(false);
    expect(pinStatus()).toEqual({ enabled: false, since: null });
    await savePin(PIN, null);
    expect(pinEnabled()).toBe(true);
    expect([...mockSecure.values()].some((v) => v.includes(PIN))).toBe(false);
    expect(mockSecure.get('pin.hash')).toBe(sha256(`${mockSecure.get('pin.salt')}:${PIN}`));
    expect(pinStatus().enabled).toBe(true);
    expect(pinStatus().since).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('pembandingan waktu-tetap: sama hanya bila semua huruf sama', () => {
    expect(sameDigest('abcd', 'abcd')).toBe(true);
    expect(sameDigest('abcd', 'abce')).toBe(false);
    expect(sameDigest('abcd', 'abc')).toBe(false);
  });

  it('salah ke-5 dikunci 30 detik; selama dikunci PIN benar pun ditolak; kunci tersimpan', async () => {
    await savePin(PIN, null);
    for (let i = 1; i <= 4; i++) expect((await checkPin('000111')).ok).toBe(false);
    expect(await checkPin('000111')).toEqual({ ok: false, message: 'PIN salah 5 kali. Coba lagi dalam 30 detik.', lockedFor: 30 });
    expect(pinLockLeft()).toBe(30);
    expect(Number(mockSecure.get('pin.lockMs'))).toBe(30_000);
    expect((await checkPin(PIN)).ok).toBe(false);
    monoNow = 31_000;
    expect(pinLockLeft()).toBe(0);
    expect((await checkPin(PIN)).ok).toBe(true);
    expect(mockSecure.has('pin.fails')).toBe(false);
  });

  it('mengubah jam HP tidak mengakali kunci (dihitung dengan jam monoton)', async () => {
    await savePin(PIN, null);
    for (let i = 1; i <= 5; i++) await checkPin('000111');
    // Jam HP dimajukan sehari: kunci tetap
    const spy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 86_400_000);
    expect(pinLockLeft()).toBe(30);
    expect((await checkPin(PIN)).ok).toBe(false);
    spy.mockRestore();
  });

  it('"Diingat 5 menit" dengan jam monoton; dilupakan saat aplikasi ditinggalkan dan saat [Kunci sekarang]', async () => {
    await savePin(PIN, null);
    setPinRemember(5);
    await checkPin(PIN);
    monoNow = 60_000;
    expect(pinNeeded()).toBe(false);
    expect(pinNeeded(true)).toBe(true);
    expect(rememberLeft()).toBe(240);
    // Jam HP dimundurkan: tetap berakhir tepat 5 menit sesudah PIN benar
    const spy = jest.spyOn(Date, 'now').mockReturnValue(0);
    monoNow = 300_001;
    expect(pinNeeded()).toBe(true);
    spy.mockRestore();
    await checkPin(PIN);
    leaveApp();
    expect(pinNeeded()).toBe(true);
    await checkPin(PIN);
    const seen: number[] = [];
    const off = subscribeRemember(() => seen.push(rememberLeft()));
    lockNow();
    off();
    expect(pinNeeded()).toBe(true);
    expect(seen).toEqual([0]);
  });

  it('atur ulang CMS: penanda baru menghapus PIN; penanda yang sudah dilihat saat PIN dibuat tidak', async () => {
    await savePin(PIN, '2026-11-01T00:00:00.000Z');
    expect(applyPinReset('2026-11-01T00:00:00.000Z')).toBe(false);
    expect(pinEnabled()).toBe(true);
    expect(applyPinReset('2026-11-09T10:00:00.000Z')).toBe(true);
    expect(pinEnabled()).toBe(false);
    await savePin(PIN, '2026-11-09T10:00:00.000Z');
    expect(applyPinReset('2026-11-09T10:00:00.000Z')).toBe(false);
    expect(pinEnabled()).toBe(true);
  });
});
