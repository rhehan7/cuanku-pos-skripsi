import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { AppText } from '@/components/AppText';
import { getDb } from '@/db/database';
import { loadPriceSettings } from '@/db/pengaturan';
import { listProducts } from '@/db/produk';
import { recordSale } from '@/db/transaksi';
import type { CartDraft } from '@/domain/keranjang';
import { size } from '@/theme/tokens';

type JournalMode = 'wal' | 'delete';

/** Nilai tengah dan persentil (ms, satu angka di belakang koma) dari daftar lama simpan. */
function summarize(times: number[]): { median: number; p90: number; max: number } {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (ratio: number) => sorted[Math.min(sorted.length - 1, Math.floor(ratio * sorted.length))];
  const round = (ms: number) => Math.round(ms * 10) / 10;
  return { median: round(at(0.5)), p90: round(at(0.9)), max: round(sorted[sorted.length - 1]) };
}

/**
 * Pengukur waktu Simpan Transaksi: WAL dibandingkan mode jurnal lama (DELETE), bergantian di sesi aplikasi yang sama
 * (pemilik 01/12/2026, Log Q-443: "gabung ke sesi uji Klasik nanti"). HANYA ada di build pengukur (`EXPO_PUBLIC_UKUR=1`,
 * lihat `app/ukur-jurnal.tsx`); build UAT/pilot biasa tidak memuat halaman ini.
 *
 * Dibuka lewat tautan `cuankupos://ukur-jurnal?n=15&ulang=3`: setiap putaran mengganti mode jurnal koneksi yang sedang
 * dipakai (`PRAGMA journal_mode`), lalu menyimpan `n` transaksi tunai (3 produk, jalur `recordSale` yang sama dengan Catat
 * Transaksi: transaksi database, stok, nomor transaksi, ringkasan uang masuk lewat trigger) dan mencatat lamanya. Urutan
 * WAL dan DELETE bergantian supaya keadaan HP (panas, cache) sama-sama dialami kedua mode. Hasil tampil di layar dan di log
 * HP (awalan "[ukur]"). Transaksi yang dibuat ikut tersimpan, jadi hanya dipakai pada data uji yang nanti dibuang.
 * Membuka ulang aplikasi mengembalikan WAL (`applyConnectionSettings`).
 */
export default function UkurJurnalScreen() {
  const params = useLocalSearchParams<{ n?: string; ulang?: string }>();
  const [lines, setLines] = useState<string[]>(['Menyiapkan…']);

  useEffect(() => {
    const count = Math.max(1, Number(params.n) || 15);
    const rounds = Math.max(1, Number(params.ulang) || 3);
    const products = listProducts()
      .filter((product) => product.unit === 'pcs' && product.stock >= count * rounds * 2)
      .slice(0, 3);
    const mode = loadPriceSettings().defaultMode;
    const cart: CartDraft = { items: products.map((product) => ({ productId: product.id, qty: 1, mode })), updatedAt: new Date().toISOString() };
    const db = getDb();
    const results: string[] = [];
    // Satu putaran = satu mode jurnal; dijalankan bergiliran lewat setTimeout supaya layar sempat menampilkan kemajuan
    const order: JournalMode[] = Array.from({ length: rounds * 2 }, (_, index) => (index % 2 === 0 ? 'wal' : 'delete'));
    let step = 0;
    let timer: ReturnType<typeof setTimeout>;
    const runRound = () => {
      const journal = order[step];
      const active = db.getFirstSync<{ journal_mode: string }>(`PRAGMA journal_mode = ${journal === 'wal' ? 'WAL' : 'DELETE'}`)?.journal_mode;
      const times: number[] = [];
      for (let index = 0; index < count; index++) {
        const start = performance.now();
        const saved = recordSale(cart, { method: 'TUNAI', received: 10_000_000 }, new Date());
        times.push(performance.now() - start);
        if (!saved.ok) break;
      }
      const { median, p90, max } = summarize(times);
      const line = `${step + 1}. ${active}: ${times.length} transaksi, median ${median} ms, p90 ${p90} ms, maks ${max} ms`;
      console.log(`[ukur] jurnal ${line}`);
      results.push(line);
      setLines([...results]);
      step++;
      if (step < order.length) timer = setTimeout(runRound, 500);
      else {
        // Kembali ke WAL seperti biasa aplikasi
        db.execSync('PRAGMA journal_mode = WAL;');
        console.log('[ukur] jurnal selesai');
        setLines([...results, 'Selesai (kembali ke WAL).']);
      }
    };
    timer = setTimeout(() => {
      if (products.length < 3) setLines(['Produk ber-stok cukup kurang dari 3; pakai data uji.']);
      else runRound();
    }, 800);
    return () => clearTimeout(timer);
  }, [params.n, params.ulang]);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {lines.map((line) => (
        <AppText key={line}>{line}</AppText>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: size.screenGutter, gap: 8 },
});
