import { BACKUP_APP, BACKUP_FORMAT, type BackupManifest } from './backup';
import { CRC_CHUNK, crc32, crc32Chunked, isSafeEntryName, packBackup, unpackBackup } from './backup-kemas';

const manifest: BackupManifest = {
  app: BACKUP_APP,
  format: BACKUP_FORMAT,
  dbVersion: 16,
  createdAt: new Date(2026, 10, 19, 14, 30).toISOString(),
  kind: 'manual',
  storeName: 'Toko Kelontong Pak Huri',
  deviceId: 'hp-1',
  photos: [{ name: 'produk-1.jpg', bytes: 3 }],
  counts: { products: 13, transactions: 240, customers: 18 },
};
const bytes = (...n: number[]) => new Uint8Array(n);
const entries = [
  { name: 'database.sqlite', data: bytes(83, 81, 76, 105, 116, 101, 0, 1, 2) },
  { name: 'foto/produk-1.jpg', data: bytes(255, 216, 255) },
  { name: 'pengaturan.json', data: new TextEncoder().encode('{"setting.tampilan":"klasik","nama":"Warung Bu Éka"}') },
  { name: 'kosong.txt', data: bytes() },
];

describe('CRC-32 (pemeriksa file rusak)', () => {
  it('nilai baku: "123456789" → CBF43926', () => {
    expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926');
  });
});

describe('Kemas & bongkar file cadangan .cuanku (Fitur 6, Log Q-222 no.1)', () => {
  it('dikemas lalu dibongkar → daftar isi & semua berkas sama persis (termasuk huruf non-ASCII dan berkas kosong)', () => {
    const r = unpackBackup(packBackup(manifest, entries));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.manifest).toEqual(manifest);
    expect(r.entries.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    r.entries.forEach((e, i) => expect([...e.data]).toEqual([...entries[i].data]));
  });

  it('file lain (foto, PDF, teks) → bukan cadangan', () => {
    expect(unpackBackup(bytes(255, 216, 255, 224))).toEqual({ ok: false, problem: 'BUKAN_CADANGAN' });
    expect(unpackBackup(new TextEncoder().encode('Halo, ini bukan cadangan'))).toEqual({ ok: false, problem: 'BUKAN_CADANGAN' });
  });

  it('file terpotong saat dikirim → rusak (tidak dipulihkan setengah jadi)', () => {
    const packed = packBackup(manifest, entries);
    for (const cut of [20, packed.length - 50, packed.length - 1]) {
      expect(unpackBackup(packed.slice(0, cut))).toEqual({ ok: false, problem: 'RUSAK' });
    }
  });

  it('satu byte berubah di mana pun → rusak (CRC)', () => {
    const packed = packBackup(manifest, entries);
    const changed = packed.slice();
    changed[Math.floor(packed.length / 2)] ^= 0xff;
    expect(unpackBackup(changed)).toEqual({ ok: false, problem: 'RUSAK' });
  });

  it('daftar isi tidak lengkap di dalam file utuh → rusak', () => {
    const broken = { ...manifest, counts: undefined } as unknown as BackupManifest;
    expect(unpackBackup(packBackup(broken, []))).toEqual({ ok: false, problem: 'RUSAK' });
  });

  it('nama berkas yang bisa keluar dari folder tujuan ditolak saat dikemas', () => {
    expect(isSafeEntryName('foto/a.jpg')).toBe(true);
    expect(isSafeEntryName('../luar.db')).toBe(false);
    expect(isSafeEntryName('foto/../../luar.db')).toBe(false);
    expect(isSafeEntryName('/data/x')).toBe(false);
    expect(isSafeEntryName('')).toBe(false);
    expect(() => packBackup(manifest, [{ name: '../x', data: bytes(1) }])).toThrow();
    expect(() => packBackup(manifest, [entries[0], entries[0]])).toThrow();
  });
});

describe('CRC bertahap (Log Q-446: daftar cadangan tidak macet saat file besar diperiksa)', () => {
  const noPause = () => Promise.resolve();
  it('hasilnya sama persis dengan CRC sekaligus, juga lebih dari satu potongan', async () => {
    const big = new Uint8Array(CRC_CHUNK * 2 + 12345).map((_, i) => (i * 31 + 7) & 0xff);
    for (const end of [0, 1, 1000, CRC_CHUNK, CRC_CHUNK + 1, big.length]) {
      expect(await crc32Chunked(big, end, noPause)).toBe(crc32(big, end));
    }
  });
  it('memberi jeda di antara potongan (layar sempat menanggapi)', async () => {
    let pauses = 0;
    await crc32Chunked(new Uint8Array(CRC_CHUNK * 3), CRC_CHUNK * 3, () => {
      pauses++;
      return Promise.resolve();
    });
    expect(pauses).toBe(2);
  });
  it('unpackBackup memakai CRC yang sudah dihitung; CRC salah tetap ditolak', async () => {
    const packed = packBackup(manifest, entries);
    const checksum = await crc32Chunked(packed, packed.length - 4, noPause);
    expect(unpackBackup(packed, checksum).ok).toBe(true);
    expect(unpackBackup(packed, checksum ^ 1)).toEqual({ ok: false, problem: 'RUSAK' });
  });
});
