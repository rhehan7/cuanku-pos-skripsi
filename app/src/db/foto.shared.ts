/**
 * Foto produk dan foto QRIS toko (Log Q-104, Q-218): pilih dari kamera/galeri → potong → perkecil → simpan. Bagian yang
 * sama untuk HP dan pratinjau web; penyimpanan berbeda (`foto.ts` = file di folder aplikasi, `foto.web.ts` = data URI).
 */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** produk = kartu produk (persegi); qris = gambar QRIS toko yang harus tetap tajam supaya bisa dipindai. */
export type PhotoKind = 'produk' | 'qris';
export type PhotoSource = 'kamera' | 'galeri';

/** ok = berkas siap dipakai; batal = user menutup kamera/galeri (diam saja); izin = izin kamera ditolak; gagal = error lain. */
export type PickResult = { ok: true; uri: string } | { ok: false; reason: 'batal' | 'izin' | 'gagal' };

/*
 * Ukuran hasil (Log Q-104): produk dipotong persegi lalu 512 px (cukup tajam untuk kartu terbesar ±440 px fisik), WebP
 * ±70% (±20–50 KB, foto kamera asli 3–5 MB). QRIS tidak dipaksa persegi (potongan bebas, owner memilih area kodenya) dan sisi
 * terpanjang paling besar 1.000 px, kualitas 90%, supaya modul QR tetap tegas saat dipindai dari layar HP.
 */
const SPEC: Record<PhotoKind, { max: number; compress: number; aspect?: [number, number] }> = {
  produk: { max: 512, compress: 0.7, aspect: [1, 1] },
  qris: { max: 1000, compress: 0.9 },
};

/** Cara menyimpan hasil olahan: `base64` = minta data base64 (web); `persist` menyimpan dan mengembalikan alamat foto. */
export interface PhotoStore {
  base64: boolean;
  persist: (uri: string, base64?: string) => string;
}

/** Buka kamera / galeri, potong, perkecil, lalu simpan lewat `store`. */
export async function pickAndProcess(kind: PhotoKind, source: PhotoSource, store: PhotoStore): Promise<PickResult> {
  try {
    const spec = SPEC[kind];
    if (source === 'kamera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return { ok: false, reason: 'izin' };
    }
    // Galeri memakai pemilih foto sistem Android (tanpa izin penyimpanan); allowsEditing = layar potong bawaan
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: spec.aspect, quality: 1 };
    const picked = source === 'kamera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return { ok: false, reason: 'batal' };
    // Diperkecil hanya bila lebih besar dari batas; sisi terpanjang yang dibatasi supaya perbandingan sisi tetap
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > spec.max) ctx.resize(asset.width >= asset.height ? { width: spec.max } : { height: spec.max });
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.WEBP, compress: spec.compress, base64: store.base64 });
    return { ok: true, uri: store.persist(saved.uri, saved.base64) };
  } catch {
    return { ok: false, reason: 'gagal' };
  }
}

/** Bagian foto yang dipotong (piksel asli), dari layar potong sendiri (`domain/potong-foto.ts`). */
export interface CropArea {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/** Foto sementara (di cache) beserta ukurannya, untuk layar potong sendiri. */
export type RawPhoto = { uri: string; width: number; height: number };
export type RawPickResult = ({ ok: true } & RawPhoto) | { ok: false; reason: 'batal' | 'izin' | 'gagal' };

/**
 * Foto produk dari kamera/galeri TANPA layar potong bawaan (Log Q-385: dipotong di layar potong sendiri). Foto besar (kamera
 * 4000 px) diperkecil dulu ke sisi terpanjang 2.000 px supaya geser/perbesar di layar tetap ringan; hasil akhir tetap 512 px.
 */
export async function pickRaw(source: PhotoSource): Promise<RawPickResult> {
  try {
    if (source === 'kamera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return { ok: false, reason: 'izin' };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1 };
    const picked = source === 'kamera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return { ok: false, reason: 'batal' };
    const ctx = ImageManipulator.manipulate(asset.uri);
    if (Math.max(asset.width, asset.height) > RAW_MAX) ctx.resize(asset.width >= asset.height ? { width: RAW_MAX } : { height: RAW_MAX });
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
    return { ok: true, uri: saved.uri, width: saved.width, height: saved.height };
  } catch {
    return { ok: false, reason: 'gagal' };
  }
}

const RAW_MAX = 2000;

/** [Putar] di layar potong: foto diputar 90° searah jarum jam (file sementara baru). */
export async function rotateRaw(photo: RawPhoto): Promise<RawPhoto> {
  const image = await ImageManipulator.manipulate(photo.uri).rotate(90).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Bagian yang terlihat di kotak → foto sementara 512 px (untuk Hapus latar di layar potong). */
export async function cropRaw(photo: RawPhoto, area: CropArea): Promise<RawPhoto> {
  // Sisi terpanjang 512 px (potongan boleh tidak persegi bila foto terlihat utuh di kotak, Log Q-387)
  const longest = area.width >= area.height ? { width: SPEC.produk.max } : { height: SPEC.produk.max };
  const image = await ImageManipulator.manipulate(photo.uri).crop(area).resize(longest).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/**
 * Simpan foto yang sudah diolah di HP (hasil layar potong / Hapus latar) dengan format foto produk yang sama (WebP ±70%,
 * sisi terpanjang paling besar 512 px), lalu lewat `store` seperti foto dari kamera/galeri. `area` = dipotong dulu.
 */
export async function storeProcessed(kind: PhotoKind, uri: string, store: PhotoStore, area?: CropArea): Promise<string> {
  const spec = SPEC[kind];
  const ctx = ImageManipulator.manipulate(uri);
  if (area) ctx.crop(area);
  // Sisi terpanjang dibatasi (foto bisa tidak persegi, Log Q-387); ukuran asli tidak diketahui tanpa potongan → lebar
  ctx.resize(area && area.height > area.width ? { height: spec.max } : { width: spec.max });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.WEBP, compress: spec.compress, base64: store.base64 });
  return store.persist(saved.uri, saved.base64);
}

/** Pesan untuk user bila memilih foto tidak berhasil (jangan pernah diam); null = dibatalkan sendiri oleh user. */
export function pickProblem(reason: 'batal' | 'izin' | 'gagal'): string | null {
  if (reason === 'batal') return null;
  if (reason === 'izin') return 'Kamera belum diizinkan. Izinkan kamera untuk Cuanku di pengaturan HP, atau pilih foto dari galeri.';
  return 'Foto gagal diambil. Coba lagi, atau pilih foto lain.';
}
