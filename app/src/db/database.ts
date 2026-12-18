/**
 * Database data toko di HP (SQLite, offline). Skema dari spesifikasi F (draf model data): ID UUID, setiap baris punya
 * created_at, updated_at, device_id (persiapan sinkronisasi antar HP); uang Rupiah bulat, jumlah berat gram, nilai
 * persediaan mili-rupiah. Migrasi bernomor lewat PRAGMA user_version: daftarnya di migrasi.ts (tambah elemen baru di
 * MIGRATIONS, jangan ubah yang lama); file ini membuka koneksi dan menjalankannya.
 */
import * as SQLite from 'expo-sqlite';

import type { ProductUnit } from '@/domain/produk';
import { installationId } from '@/sync/perangkat';
import { MIGRATIONS } from './migrasi';

let db: SQLite.SQLiteDatabase | null = null;

/** Versi database = banyak migrasi yang sudah jalan (PRAGMA user_version); juga dicatat di file cadangan (Fitur 6). */
export function schemaVersion(target: SQLite.SQLiteDatabase): number {
  return target.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
}

/**
 * Jalankan migrasi yang belum jalan sampai versi terbaru. Dipakai saat database HP dibuka, dan saat restore untuk
 * memperbarui salinan dari cadangan versi lama (Fitur 6.1 "Versi file": migrasi yang sama dengan pembaruan aplikasi).
 */
export function migrateDatabase(target: SQLite.SQLiteDatabase): void {
  // Foreign key dimatikan selama migrasi (tidak bisa diubah di dalam transaksi), supaya tabel bisa dibuat ulang; setiap
  // migrasi tetap diperiksa dengan foreign_key_check sebelum disimpan (langkah resmi SQLite)
  target.execSync('PRAGMA foreign_keys = OFF;');
  for (let version = schemaVersion(target); version < MIGRATIONS.length; version++) {
    // Satu migrasi = satu transaksi: gagal di tengah → database tetap di versi sebelumnya
    target.withTransactionSync(() => {
      MIGRATIONS[version](target);
      if (target.getFirstSync('PRAGMA foreign_key_check')) throw new Error(`Migrasi ${version + 1}: rujukan antartabel rusak`);
      target.execSync(`PRAGMA user_version = ${version + 1}`);
    });
  }
  target.execSync('PRAGMA foreign_keys = ON;');
}

/** Database yang sudah dimigrasi ke versi terbaru (dibuka sekali). */
export function getDb(): SQLite.SQLiteDatabase {
  if (db) return db;
  const opened = SQLite.openDatabaseSync('cuanku.db');
  migrateDatabase(opened);
  applyConnectionSettings(opened);
  db = opened;
  return db;
}

/**
 * Pengaturan koneksi untuk kinerja (pemilik 01/12/2026, Log Q-439: "gunakan kemampuan terbaik yang sudah ada di SQLite"),
 * dijalankan di luar transaksi (aturan SQLite) setiap database dibuka / setelah dipulihkan:
 * - `journal_mode = WAL` (dianjurkan dokumentasi SQLite & expo-sqlite): menyimpan lebih cepat, dan membaca tidak perlu
 *   menunggu tulisan selesai (mis. backup malam di latar tidak menahan halaman). Keamanan data tetap: `synchronous`
 *   dibiarkan bawaan (FULL), jadi transaksi yang sudah tersimpan tidak hilang walau HP mati mendadak. Cadangan tetap
 *   utuh karena diambil lewat koneksi (`serializeAsync`), bukan menyalin file.
 * - `PRAGMA optimize`: SQLite memperbarui statistik tabel bila perlu (cepat; 0x10002 = batasi kerja saat baru dibuka),
 *   supaya pemilih indeks memakai jalur tercepat.
 */
export function applyConnectionSettings(target: SQLite.SQLiteDatabase): void {
  target.execSync('PRAGMA journal_mode = WAL;');
  target.execSync('PRAGMA optimize = 0x10002;');
}

/** Waktu dan perangkat untuk kolom created_at/updated_at/device_id. */
export const stamp = () => ({ now: new Date().toISOString(), deviceId: installationId() });

/** Koneksi database HP; tipe untuk fungsi yang dijalankan di dalam transaksi milik pemanggilnya. */
export type Db = SQLite.SQLiteDatabase;

/** Kolom `unit_type` (produk dan item transaksi): 'WEIGHT' = dijual per berat (jumlah disimpan gram), selain itu pcs. */
export const unitFromDb = (unitType: string): ProductUnit => (unitType === 'WEIGHT' ? 'kg' : 'pcs');
export const unitToDb = (unit: ProductUnit): 'WEIGHT' | 'PCS' => (unit === 'kg' ? 'WEIGHT' : 'PCS');
