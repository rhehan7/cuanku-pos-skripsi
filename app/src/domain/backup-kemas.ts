/**
 * Bentuk file cadangan `.cuanku` (Fitur 6, Log Q-222 no.1: SATU file berisi database + semua foto + pengaturan; dikemas
 * sendiri tanpa pustaka zip, aturan "buat sendiri"). Murni: hanya byte masuk → byte keluar, supaya bisa diuji tuntas tanpa
 * HP; membaca/menulis file sungguhan ada di lapisan data.
 *
 * Susunan byte (BACKUP_FORMAT 1; semua angka bilangan bulat tanpa tanda, urutan big-endian):
 *   "CUANKU-BACKUP\n"                       penanda (14 byte) → file lain langsung dikenali bukan cadangan
 *   u32 panjang daftar isi + daftar isi      JSON UTF-8 (BackupManifest), bisa dibaca tanpa membongkar isi
 *   u32 banyak berkas
 *   per berkas: u16 panjang nama + nama UTF-8, u32 panjang isi + isi
 *   u32 CRC-32 dari semua byte sebelumnya    file terpotong / berubah saat dikirim → RUSAK, tidak dipulihkan setengah jadi
 */
import { parseManifest, type BackupManifest, type ManifestProblem } from './backup';

const MAGIC = 'CUANKU-BACKUP\n';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const MAGIC_BYTES = encoder.encode(MAGIC);

/** Satu berkas di dalam cadangan, mis. "database.sqlite", "foto/produk-1.jpg", "pengaturan.json". */
export interface BackupEntry {
  name: string;
  data: Uint8Array;
}

// Tabel CRC-32 (polinom standar 0xEDB88320, sama dengan zip/PNG): dihitung sekali saat dipakai pertama
let crcTable: Uint32Array | null = null;
function table(): Uint32Array {
  if (crcTable) return crcTable;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  crcTable = t;
  return t;
}

/**
 * Lanjutkan CRC `c` atas byte [start, stop). Sengaja fungsi biasa (bukan async): di dalam fungsi async, mesin JS HP (Hermes)
 * menyimpan variabel perulangan sebagai status fungsi, sehingga perulangan ketat ini ±5× lebih lambat (cadangan 78 MB: CRC
 * 13,9 detik, diukur di HP pemilik 02/12/2026, Log Q-446).
 */
function crcUpdate(c: number, bytes: Uint8Array, start: number, stop: number): number {
  const t = table();
  let crc = c;
  for (let i = start; i < stop; i++) crc = t[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return crc;
}

/** CRC-32 sebagian byte [0, end). */
export function crc32(bytes: Uint8Array, end = bytes.length): number {
  return (crcUpdate(0xffffffff, bytes, 0, end) ^ 0xffffffff) >>> 0;
}

/**
 * Banyak byte per potongan CRC bertahap: ±0,1 detik hitungan di HP, cukup kecil supaya layar tetap menanggapi sentuhan di
 * sela-selanya, cukup besar supaya jeda antar-potongan (menunggu giliran frame) tidak memperlambat total (1 MB = 82 jeda untuk
 * cadangan 78 MB: total 13 detik; diukur di HP pemilik 02/12/2026, Log Q-446).
 */
export const CRC_CHUNK = 4 << 20;

/**
 * CRC-32 sama persis dengan `crc32`, tetapi dihitung per potongan dan `pause()` ditunggu di antaranya (Log Q-446). File
 * cadangan bisa puluhan MB; dihitung sekaligus di thread JS HP memakan beberapa detik, selama itu sentuhan, tombol Kembali,
 * dan indikator "Sedang memeriksa…" tidak diproses (daftar cadangan tampak macet). `pause` diisi pemanggil (mis. jeda
 * setTimeout), supaya fungsi ini tetap murni tanpa UI.
 */
export async function crc32Chunked(bytes: Uint8Array, end: number, pause: () => Promise<void>): Promise<number> {
  let c = 0xffffffff;
  for (let start = 0; start < end; start += CRC_CHUNK) {
    const stop = Math.min(end, start + CRC_CHUNK);
    c = crcUpdate(c, bytes, start, stop);
    if (stop < end) await pause();
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Nama berkas aman: tidak kosong, tanpa "..", tanpa garis miring di awal (tidak bisa keluar dari folder tujuan saat dibongkar). */
export function isSafeEntryName(name: string): boolean {
  return name.length > 0 && name.length <= 200 && !name.startsWith('/') && !name.startsWith('\\') && !name.split(/[\\/]/).includes('..');
}

/** Kemas daftar isi + berkas menjadi isi file `.cuanku`. Nama berkas tidak aman / ganda → error (kesalahan program, bukan user). */
export function packBackup(manifest: BackupManifest, entries: readonly BackupEntry[]): Uint8Array {
  const names = new Set<string>();
  for (const entry of entries) {
    if (!isSafeEntryName(entry.name) || names.has(entry.name)) throw new Error(`Nama berkas cadangan tidak sah: ${entry.name}`);
    names.add(entry.name);
  }
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  const nameBytes = entries.map((entry) => encoder.encode(entry.name));
  const size =
    MAGIC_BYTES.length + 4 + manifestBytes.length + 4 + entries.reduce((sum, entry, i) => sum + 2 + nameBytes[i].length + 4 + entry.data.length, 0) + 4;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  out.set(MAGIC_BYTES, at);
  at += MAGIC_BYTES.length;
  view.setUint32(at, manifestBytes.length);
  at += 4;
  out.set(manifestBytes, at);
  at += manifestBytes.length;
  view.setUint32(at, entries.length);
  at += 4;
  entries.forEach((entry, i) => {
    view.setUint16(at, nameBytes[i].length);
    at += 2;
    out.set(nameBytes[i], at);
    at += nameBytes[i].length;
    view.setUint32(at, entry.data.length);
    at += 4;
    out.set(entry.data, at);
    at += entry.data.length;
  });
  view.setUint32(at, crc32(out, at));
  return out;
}

export type UnpackResult = { ok: true; manifest: BackupManifest; entries: BackupEntry[] } | { ok: false; problem: ManifestProblem };

/** Penanda di awal file cocok? (cek cepat sebelum membaca semuanya). */
const hasMagic = (bytes: Uint8Array) => bytes.length >= MAGIC_BYTES.length && MAGIC_BYTES.every((b, i) => bytes[i] === b);

/**
 * Bongkar isi file `.cuanku`. Penanda tidak cocok → BUKAN_CADANGAN; CRC tidak cocok, panjang tidak masuk akal, nama berkas
 * tidak aman, atau daftar isi tidak lengkap → RUSAK. Isi yang dikembalikan selalu utuh (tidak pernah sebagian).
 * `checksum` = CRC-32 byte [0, panjang − 4) yang sudah dihitung bertahap (`crc32Chunked`); kosong = dihitung di sini.
 */
export function unpackBackup(bytes: Uint8Array, checksum?: number): UnpackResult {
  if (!hasMagic(bytes)) return { ok: false, problem: 'BUKAN_CADANGAN' };
  const rusak = { ok: false, problem: 'RUSAK' } as const;
  if (bytes.length < MAGIC_BYTES.length + 4 + 4 + 4) return rusak;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const crcAt = bytes.length - 4;
  if (view.getUint32(crcAt) !== (checksum ?? crc32(bytes, crcAt))) return rusak;
  try {
    let at = MAGIC_BYTES.length;
    const take = (byteCount: number) => {
      if (at + byteCount > crcAt) throw new Error('terpotong');
      // Salinan (slice), bukan tampilan (subarray): TextDecoder di mesin JavaScript HP (Hermes) bisa salah membaca tampilan
      // yang tidak mulai dari awal buffernya, padahal di browser benar (dugaan penyebab file ditolak di HP, Log Q-344)
      const part = bytes.slice(at, at + byteCount);
      at += byteCount;
      return part;
    };
    const manifestLength = view.getUint32(at);
    at += 4;
    const parsed = parseManifest(JSON.parse(decoder.decode(take(manifestLength))));
    if (!parsed.ok) return parsed;
    if (at + 4 > crcAt) return rusak;
    const count = view.getUint32(at);
    at += 4;
    const entries: BackupEntry[] = [];
    for (let i = 0; i < count; i++) {
      if (at + 2 > crcAt) return rusak;
      const nameLength = view.getUint16(at);
      at += 2;
      const name = decoder.decode(take(nameLength));
      if (!isSafeEntryName(name)) return rusak;
      if (at + 4 > crcAt) return rusak;
      const dataLength = view.getUint32(at);
      at += 4;
      // take() sudah menyalin, jadi hasil tidak ikut berubah bila buffer file asalnya dipakai ulang
      entries.push({ name, data: take(dataLength) });
    }
    // Sisa byte di luar susunan = file tidak sesuai bentuknya
    if (at !== crcAt) return rusak;
    return { ok: true, manifest: parsed.manifest, entries };
  } catch {
    return rusak;
  }
}
