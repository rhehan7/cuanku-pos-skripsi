/**
 * Data Loyalitas di SQLite HP (Fitur 5, migrasi 11): periode loyalitas + transaksi untuk metrik pelanggan. Metrik tidak
 * disimpan, selalu dihitung dari transaksi (sumber kebenaran sama dengan Laporan, §5.0).
 */
import * as Crypto from 'expo-crypto';

import type { LoyaltyTx, PeriodRange } from '@/domain/loyalitas';
import { periodProblem, periodStatus, type LoyaltyPeriod, type PeriodProblem, activeEditProblem, canDeletePeriod, canEditPeriod, type ActiveEditProblem } from '@/domain/loyalitas-periode';
import { getDb, stamp } from './database';
import { listDebts } from './hutang';

export function listPeriods(): LoyaltyPeriod[] {
  return getDb().getAllSync<LoyaltyPeriod>('SELECT id, name, start_date AS start, end_date AS end FROM loyalty_periods WHERE archived_at IS NULL ORDER BY start_date');
}

/**
 * [Simpan] Buat Periode (§5.4): aturan tanggal dicek ulang di dalam transaksi yang sama dengan penyimpanannya (mulai
 * sebelum selesai, tidak bertabrakan, berurutan tanpa celah). Hasil = masalah (untuk dialog) atau periode baru.
 */
export function createPeriod(name: string, start: string, end: string): { ok: true; period: LoyaltyPeriod } | { ok: false; problem: PeriodProblem | 'NAMA_KOSONG' } {
  if (!name.trim()) return { ok: false, problem: 'NAMA_KOSONG' };
  const db = getDb();
  let result: { ok: true; period: LoyaltyPeriod } | { ok: false; problem: PeriodProblem | 'NAMA_KOSONG' } = { ok: false, problem: 'TANGGAL_TIDAK_VALID' };
  db.withTransactionSync(() => {
    const problem = periodProblem({ start, end }, listPeriods());
    if (problem) {
      result = { ok: false, problem };
      return;
    }
    const { now, deviceId } = stamp();
    const id = Crypto.randomUUID();
    db.runSync('INSERT INTO loyalty_periods (id, name, start_date, end_date, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, name.trim(), start, end, now, now, deviceId]);
    result = { ok: true, period: { id, name: name.trim(), start, end } };
  });
  return result;
}

/**
 * Ubah periode (§5.2: hanya yang Belum Dimulai). Supaya periode tetap berurutan tanpa celah, hanya periode TERAKHIR yang
 * bisa diubah; dicek ulang di dalam transaksi. Tanggal Mulai-nya tetap harus sehari setelah periode sebelumnya (layar
 * menguncinya); aturan lain sama dengan Buat Periode.
 */
export function updatePeriod(id: string, name: string, start: string, end: string): { ok: true } | { ok: false; problem: PeriodProblem | ActiveEditProblem | 'NAMA_KOSONG' | 'TIDAK_BISA_DIUBAH' } {
  if (!name.trim()) return { ok: false, problem: 'NAMA_KOSONG' };
  const db = getDb();
  let result: { ok: true } | { ok: false; problem: PeriodProblem | ActiveEditProblem | 'NAMA_KOSONG' | 'TIDAK_BISA_DIUBAH' } = { ok: false, problem: 'TIDAK_BISA_DIUBAH' };
  db.withTransactionSync(() => {
    const all = listPeriods();
    const period = all.find((saved) => saved.id === id);
    // Periode terakhir yang Belum Dimulai atau Aktif (Log Q-318); Aktif: Tanggal Mulai terkunci, Selesai paling cepat hari ini
    const today = new Date();
    if (!period || !canEditPeriod(period, all, today)) return;
    const problem = (periodStatus(period, today) === 'AKTIF' ? activeEditProblem(period, { start, end }, today) : null) ?? periodProblem({ start, end }, all, id);
    if (problem) {
      result = { ok: false, problem };
      return;
    }
    db.runSync('UPDATE loyalty_periods SET name = ?, start_date = ?, end_date = ?, updated_at = ? WHERE id = ?', [name.trim(), start, end, stamp().now, id]);
    result = { ok: true };
  });
  return result;
}

/**
 * Hapus periode (Log Q-320): diarsip (tidak dihapus dari database), hanya periode terakhir yang Belum Dimulai. Dicek ulang di
 * dalam transaksi yang sama dengan penyimpanannya. false = tidak memenuhi syarat (mis. sudah dimulai / sudah dihapus).
 */
export function archivePeriod(id: string): boolean {
  const db = getDb();
  let done = false;
  db.withTransactionSync(() => {
    const all = listPeriods();
    const period = all.find((saved) => saved.id === id);
    if (!period || !canDeletePeriod(period, all, new Date())) return;
    const { now } = stamp();
    db.runSync('UPDATE loyalty_periods SET archived_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    done = true;
  });
  return done;
}

/**
 * Transaksi untuk metrik Loyalitas periode `p` (Valid & Dibatalkan; aturan hitungnya di domain/loyalitas.ts
 * `profitPlacement`). Hanya yang bisa menyentuh periode itu dibaca (Log Q-439: dulu seluruh tabel, ±45.000 baris untuk data
 * setahun, membuat Loyalitas terbuka 5–7 detik di HP): dibuat di periode ini, hutang yang belum lunas (keadaan hari ini,
 * periode mana pun), dan hutang yang lunas di periode ini. Batas periode = tengah malam waktu HP, sama dengan `dayKey`.
 * `customerId`: hanya satu pelanggan (Detail Pelanggan; null = Pembeli Tanpa Nama); tidak diisi = semua pelanggan.
 */
export function loyaltyTransactions(periodRange: PeriodRange, customerId?: string | null): LoyaltyTx[] {
  const [startYear, startMonth, startDay] = periodRange.start.split('-').map(Number);
  const [endYear, endMonth, endDay] = periodRange.end.split('-').map(Number);
  const from = new Date(startYear, startMonth - 1, startDay).toISOString();
  const to = new Date(endYear, endMonth - 1, endDay + 1).toISOString();
  const forCustomer = customerId === undefined ? '' : customerId === null ? 'AND customer_id IS NULL' : 'AND customer_id = ?';
  const customerParams = customerId ? [customerId] : [];
  const columns = 'id, number, customer_id, created_at, status, payment_method, payment_status, paid_off_at, total, profit';
  // Tiga bagian digabung UNION (bukan satu WHERE … OR …) supaya setiap bagian memakai indeksnya sendiri (migrasi 18);
  // dengan OR SQLite membaca seluruh tabel. UNION juga membuang baris kembar (transaksi yang memenuhi dua bagian)
  return getDb()
    .getAllSync<{
      id: string;
      number: string;
      customer_id: string | null;
      created_at: string;
      status: LoyaltyTx['status'];
      payment_method: LoyaltyTx['paymentMethod'];
      payment_status: LoyaltyTx['paymentStatus'];
      paid_off_at: string | null;
      total: number;
      profit: number;
    }>(
      `SELECT ${columns} FROM transactions WHERE created_at >= ? AND created_at < ? ${forCustomer}
       UNION SELECT ${columns} FROM transactions WHERE payment_status = 'BELUM_LUNAS' AND payment_method = 'HUTANG' AND status = 'VALID' ${forCustomer}
       UNION SELECT ${columns} FROM transactions WHERE payment_method = 'HUTANG' AND paid_off_at >= ? AND paid_off_at < ? AND status = 'VALID' ${forCustomer}`,
      [from, to, ...customerParams, ...customerParams, from, to, ...customerParams],
    )
    .map((row) => ({
      id: row.id,
      number: row.number,
      customerId: row.customer_id,
      createdAt: new Date(row.created_at),
      status: row.status,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      paidOffAt: row.paid_off_at ? new Date(row.paid_off_at) : null,
      total: row.total,
      profit: row.profit,
    }));
}

/** Sisa hutang per pelanggan (Total hutang, §5.1), dari data hutang yang sama dengan halaman Hutang. */
export const debtsByCustomer = (): Map<string, number> => new Map(listDebts().map((debt) => [debt.customerId, debt.remaining]));
