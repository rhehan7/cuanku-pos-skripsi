/**
 * Pengaturan harga toko yang tersimpan di HP (Log Q-100). Penyimpanan kecil yang sama dengan pilihan tampilan
 * (`prefs.ts` di HP, `prefs.web.ts` di browser), bukan tabel: hanya satu nilai per toko di HP ini. Transaksi yang
 * tersimpan mencatat pengaturannya sendiri (snapshot), jadi mengubah pengaturan tidak mengubah transaksi lama.
 */
import type { PriceSettings } from '@/domain/harga-paket';
import { NOTA_FOOTER, type NotaSettings } from '@/domain/nota';
import { parsePriceSettings } from '@/domain/pengaturan-harga';
import { getPref, removePref, setPref } from './prefs';

const KEY = 'setting.harga';

export const loadPriceSettings = (): PriceSettings => parsePriceSettings(getPref(KEY));

export function savePriceSettings(next: PriceSettings) {
  setPref(KEY, JSON.stringify(next));
}

const MDR_KEY = 'setting.mdr';

/**
 * Persentase MDR QRIS (Pengaturan Toko → QRIS) dalam teks keypad persen, mis. "0,7". Bawaan 0 (spesifikasi D: boleh 0,
 * default 0). Dipakai saat transaksi / pembayaran hutang QRIS disimpan (Biaya MDR, §2.6). Sebelum 12/11/2026 isian ini
 * hanya pratinjau (toast "disimpan" tanpa penyimpanan) dan transaksi selalu memakai 0.
 */
export const loadMdrText = (): string => getPref(MDR_KEY) ?? '0';

export function saveMdrText(text: string) {
  setPref(MDR_KEY, text);
}

/** MDR dalam angka persen untuk rumus `mdrFee` ("1,5" → 1.5); teks rusak → 0. */
export function loadMdrPercent(): number {
  const percent = Number(loadMdrText().replace(',', '.'));
  return Number.isFinite(percent) && percent > 0 ? percent : 0;
}

const QRIS_KEY = 'setting.qris';

/**
 * Gambar QRIS toko (§2.6, Pengaturan Toko → QRIS): `foto` = foto QRIS toko dari kamera/galeri (Log Q-218), alamat filenya
 * di folder foto aplikasi. null = belum diatur (cara bayar QRIS terkunci). QRIS contoh bawaan (Log Q-217) dihapus pemilik
 * 28/11/2026 (Log Q-410: "sudah tidak berguna").
 */
export type QrisSetting = { kind: 'foto'; uri: string } | null;

export function loadQris(): QrisSetting {
  const raw = getPref(QRIS_KEY);
  if (!raw) return null;
  // QRIS contoh yang pernah dipasang (nilai lama "contoh" / {kind:'contoh'}, Log Q-410) dibaca sebagai belum diatur: gambar
  // contohnya sudah tidak ada di aplikasi dan memang tidak bisa dipindai. Cara bayar QRIS terkunci dan dijelaskan seperti biasa
  if (raw === 'contoh') return null;
  try {
    const parsed = JSON.parse(raw) as { kind?: string; uri?: unknown };
    if (parsed.kind === 'foto' && typeof parsed.uri === 'string' && parsed.uri) return { kind: 'foto', uri: parsed.uri };
  } catch {
    // Nilai rusak: dianggap belum diatur (QRIS terkunci dan dijelaskan), bukan error
  }
  return null;
}

export function saveQris(next: QrisSetting) {
  if (next) setPref(QRIS_KEY, JSON.stringify(next));
  else removePref(QRIS_KEY);
}

const NOTA_KEY = 'setting.nota';

/**
 * Pengaturan nota di HP ini (Pengaturan Toko → Toko, Nota dan printer). `name` = Nama di nota yang diubah pemilik; null =
 * belum pernah diubah, jadi nota memakai nama toko dari CMS (Log Q-215 A: nama di CMS = data administrasi tim Cuanku,
 * tidak dikirim balik dari HP). Nilai yang rusak/tidak ada → bawaan.
 */
export function loadNotaSettings(): NotaSettings {
  try {
    const raw = JSON.parse(getPref(NOTA_KEY) ?? '{}') as Partial<NotaSettings>;
    return {
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : null,
      footer: typeof raw.footer === 'string' && raw.footer.trim() ? raw.footer : NOTA_FOOTER,
      showSavings: typeof raw.showSavings === 'boolean' ? raw.showSavings : true,
    };
  } catch {
    return { name: null, footer: NOTA_FOOTER, showSavings: true };
  }
}

/**
 * Nama toko yang diisi di HP (kolom "Nama di nota" / "Nama toko" di edisi skripsi), atau null bila belum diisi. Fungsi tetap
 * untuk useFocusData di Dashboard: judul Dashboard edisi skripsi memakai nama ini (Log Q-433).
 */
export const loadSavedStoreName = (): string | null => loadNotaSettings().name;

export function saveNotaSettings(patch: Partial<NotaSettings>): NotaSettings {
  const next = { ...loadNotaSettings(), ...patch };
  setPref(NOTA_KEY, JSON.stringify(next));
  return next;
}
