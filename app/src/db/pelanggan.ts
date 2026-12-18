/**
 * Data Pelanggan di HP (SQLite, migrasi 5; §2.4). Data dasar bersama Loyalitas dan Hutang. Pelanggan diarsip, bukan
 * dihapus (`archived_at`), supaya transaksi lama tetap merujuk ID yang ada.
 */
import * as Crypto from 'expo-crypto';

import { customerNameError, normalizePhone, phoneError, standardName, type Customer } from '@/domain/pelanggan';
import { nameKey } from '@/domain/produk-baru';
import { getDb, stamp } from './database';

/** Gagal: `field` = kolom yang salah (pesan ditampilkan di bawah kolom itu). */
export type AddCustomerResult = { ok: true; customer: Customer } | { ok: false; error: string; field: 'name' | 'phone' };
/** Ubah: juga gagal bila pelanggannya sudah tidak ada (mis. baru dihapus). */
export type UpdateCustomerResult = AddCustomerResult | { ok: false; missing: true };
/** Gagal juga bila pelanggan masih punya hutang yang belum lunas (§2.12; syarat dari T-16/T-20) atau pesanan belum dibayar (audit, B4). */
export type ArchiveCustomerResult = { ok: true; name: string } | { ok: false; missing: true } | { ok: false; owes: true } | { ok: false; hasOrder: true };

/** Pelanggan aktif, urut nama (tanpa membedakan huruf besar/kecil). */
export function listCustomers(): Customer[] {
  return getDb().getAllSync<Customer>('SELECT id, name, phone FROM customers WHERE archived_at IS NULL ORDER BY name_key');
}

/** Pelanggan aktif; null bila tidak ada / sudah diarsip (draf keranjang lama tetap bisa dibuka sebagai Tanpa nama). */
export function getCustomer(id: string): Customer | null {
  return getDb().getFirstSync<Customer>('SELECT id, name, phone FROM customers WHERE id = ? AND archived_at IS NULL', [id]) ?? null;
}

/** Kunci nama pelanggan aktif; `exceptId` = pelanggan yang sedang diubah (namanya sendiri boleh dipakai lagi). */
const activeKeys = (exceptId?: string) =>
  new Set(
    getDb()
      .getAllSync<{ name_key: string }>('SELECT name_key FROM customers WHERE archived_at IS NULL AND id IS NOT ?', [exceptId ?? null])
      .map((row) => row.name_key),
  );

/**
 * Tambah pelanggan (dialog Tambah Pelanggan T-07; contoh Pratinjau). Diperiksa ulang di sini (nama ganda bisa muncul dari
 * halaman lain), nama distandarkan dan No. HP dirapikan ke awalan 08 sebelum disimpan.
 */
export function addCustomer(name: string, phone = ''): AddCustomerResult {
  const error = customerNameError(name, activeKeys());
  if (error) return { ok: false, error, field: 'name' };
  const cleanPhone = normalizePhone(phone);
  if (cleanPhone === null) return { ok: false, error: phoneError(phone) ?? '', field: 'phone' };
  const { now, deviceId } = stamp();
  const customer: Customer = { id: Crypto.randomUUID(), name: standardName(name), phone: cleanPhone || null };
  getDb().runSync('INSERT INTO customers (id, name, name_key, phone, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    customer.id,
    customer.name,
    nameKey(customer.name),
    customer.phone,
    now,
    now,
    deviceId,
  ]);
  return { ok: true, customer };
}

/** Kunci nama pelanggan aktif, untuk memeriksa nama ganda langsung saat diketik (T-07, T-20). */
export function customerNameKeys(exceptId?: string): Set<string> {
  return activeKeys(exceptId);
}

/**
 * Ubah nama / No. HP (Kelola Pelanggan T-20). Transaksi menyimpan ID pelanggan, jadi nama baru otomatis tampil di semua
 * transaksi lamanya (§2.4). Diperiksa ulang di sini seperti saat menambah.
 */
export function updateCustomer(id: string, name: string, phone = ''): UpdateCustomerResult {
  const db = getDb();
  if (!getCustomer(id)) return { ok: false, missing: true };
  const error = customerNameError(name, activeKeys(id));
  if (error) return { ok: false, error, field: 'name' };
  const cleanPhone = normalizePhone(phone);
  if (cleanPhone === null) return { ok: false, error: phoneError(phone) ?? '', field: 'phone' };
  const { now, deviceId } = stamp();
  const customer: Customer = { id, name: standardName(name), phone: cleanPhone || null };
  db.runSync('UPDATE customers SET name = ?, name_key = ?, phone = ?, updated_at = ?, device_id = ? WHERE id = ?', [customer.name, nameKey(customer.name), customer.phone, now, deviceId, id]);
  return { ok: true, customer };
}

/**
 * Hapus pelanggan = arsip (siap sinkronisasi; transaksi lama tetap merujuk ID dan namanya tetap terbaca). Namanya boleh
 * dipakai lagi untuk pelanggan baru. Pelanggan yang masih punya hutang belum lunas tidak boleh dihapus (diperiksa juga di
 * layar sebelum dialog hapus; di sini penjaga terakhir).
 */
export function archiveCustomer(id: string): ArchiveCustomerResult {
  const existing = getCustomer(id);
  if (!existing) return { ok: false, missing: true };
  const owes = getDb().getFirstSync(
    "SELECT 1 FROM transactions WHERE customer_id = ? AND status = 'VALID' AND payment_method = 'HUTANG' AND payment_status = 'BELUM_LUNAS' LIMIT 1",
    [id],
  );
  if (owes) return { ok: false, owes: true };
  if (getDb().getFirstSync("SELECT 1 FROM orders WHERE customer_id = ? AND status = 'MENUNGGU' LIMIT 1", [id])) return { ok: false, hasOrder: true };
  const { now, deviceId } = stamp();
  getDb().runSync('UPDATE customers SET archived_at = ?, updated_at = ?, device_id = ? WHERE id = ?', [now, now, deviceId, id]);
  return { ok: true, name: existing.name };
}

