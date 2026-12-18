/**
 * Pengaturan harga toko (Pengaturan Toko U-02, spesifikasi D; Log Q-100): pembulatan (mode + arah) dan cara hitung harga
 * paket bawaan. Disimpan di HP sebagai teks JSON; isi yang rusak atau dari versi lain dibaca sebagai bawaan per kolom,
 * supaya halaman harga tidak pernah gagal dibuka. Murni tanpa UI dan penyimpanan.
 */
import { DEFAULT_PRICE_SETTINGS, roundPrice, type CalcMode, type PriceSettings, type RoundingDirection, type RoundingMode } from './harga-paket';
import { formatAngka } from './jumlah';

const ROUNDING: readonly RoundingMode[] = ['mati', 'item', 'total'];
const DIRECTION: readonly RoundingDirection[] = ['atas', 'terdekat'];
const MODE: readonly CalcMode[] = ['sisa', 'semua'];

const pick = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

export function parsePriceSettings(text: string | null): PriceSettings {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (parsed && typeof parsed === 'object') raw = parsed as Record<string, unknown>;
  } catch {
    // Isi rusak → bawaan
  }
  return {
    rounding: pick(ROUNDING, raw.rounding, DEFAULT_PRICE_SETTINGS.rounding),
    direction: pick(DIRECTION, raw.direction, DEFAULT_PRICE_SETTINGS.direction),
    defaultMode: pick(MODE, raw.defaultMode, DEFAULT_PRICE_SETTINGS.defaultMode),
  };
}

/** Kalimat keterangan pembulatan di Coba Hitung Harga (P-05), sesuai pengaturan yang berlaku. */
export function roundingCaption(settings: PriceSettings): string {
  if (settings.rounding === 'mati') return 'Pembulatan dimatikan (Pengaturan Toko).';
  if (settings.rounding === 'total') return 'Pembulatan per total transaksi: harga item tidak dibulatkan di sini (Pengaturan Toko).';
  return `Dibulatkan per item, ${settings.direction === 'atas' ? 'ke atas' : 'ke terdekat'} (Pengaturan Toko).`;
}

/**
 * Contoh pembulatan lengkap untuk satu arah (pemilik 02/11/2026, Log Q-71): setiap kemungkinan tiga digit terakhir, termasuk
 * yang tetap, dihitung dengan rumus yang sama (E.3) supaya selalu benar. Ke atas: …100 → 500, …600 → ribuan berikutnya.
 * Ke terdekat: …200 turun, …250 dan …700 → 500, …750 naik (titik tengah dibulatkan ke atas).
 */
export function roundingExamples(base: number, direction: RoundingDirection): string {
  const offsets = direction === 'atas' ? [100, 600] : [200, 250, 700, 750];
  const changed = offsets.map((offset) => `${formatAngka(base + offset)} jadi ${formatAngka(roundPrice(base + offset, direction))}`);
  return [...changed, `${formatAngka(base)} dan ${formatAngka(base + 500)} tetap`].join('; ');
}
