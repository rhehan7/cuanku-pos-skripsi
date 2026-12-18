/**
 * Printer struk Bluetooth (spesifikasi §2.7, Log Q-187, Q-188): pembungkus modul native `CuankuPrinter`
 * (app/modules/cuanku-printer, Kotlin). Modul itu hanya ada di development build; di Expo Go dan browser hasilnya null,
 * jadi layar memeriksa `printerAvailable` dan menjelaskannya ke user, bukan error.
 */
import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';

export interface PrinterDevice {
  name: string;
  address: string;
  /** Perangkat melapor sebagai printer (kelas Bluetooth "Imaging"); yang lain tetap boleh dipilih. */
  isPrinter: boolean;
  /** Kelas utama Bluetooth (BluetoothClass.Device.Major), untuk menyembunyikan yang jelas bukan printer. */
  majorClass: number;
  /** Sudah di-pair dengan HP ini (belum tentu sedang ada di dekat HP). */
  paired: boolean;
  /** false = perangkat tidak menyiarkan nama; `name` berisi alamatnya (mis. "70:C5:4D:F4:82:95"). */
  hasName: boolean;
  /** Hanya Bluetooth hemat daya (BLE): tidak bisa menjadi printer SPP. */
  bleOnly: boolean;
}

type PrinterEvents = {
  onDeviceFound: (device: PrinterDevice) => void;
  onDiscoveryFinished: () => void;
};

declare class NativePrinter extends NativeModule<PrinterEvents> {
  isSupported(): boolean;
  isEnabled(): boolean;
  hasPermission(): boolean;
  hasScanPermission(): boolean;
  requestEnable(): void;
  pairedDevices(): Promise<PrinterDevice[]>;
  startDiscovery(): Promise<void>;
  stopDiscovery(): void;
  connect(address: string): Promise<PrinterDevice>;
  write(data: Uint8Array, chunkSize: number, pauseMs: number): Promise<number>;
  disconnect(): Promise<void>;
  connectedAddress(): string | null;
}

const native = requireOptionalNativeModule<NativePrinter>('CuankuPrinter');

/** false di Expo Go / browser (modul native belum ada). */
export const printerAvailable = native !== null;

/** Kode kesalahan dari modul Kotlin (PrinterException) + 'TIDAK_TERSEDIA' dan 'LAINNYA' dari sisi JS. */
export type PrinterErrorCode =
  | 'TIDAK_TERSEDIA'
  | 'IZIN_DITOLAK'
  | 'IZIN_CARI_DITOLAK'
  | 'IZIN_LOKASI_DITOLAK'
  | 'LOKASI_MATI'
  | 'TANPA_BLUETOOTH'
  | 'BLUETOOTH_MATI'
  | 'GAGAL_MENCARI'
  | 'GAGAL_PAIR'
  | 'TIDAK_MERESPONS'
  | 'TERPUTUS'
  | 'BELUM_TERSAMBUNG'
  | 'ALAMAT_SALAH'
  | 'LAINNYA';

/** Pesan ke user per kesalahan: apa yang terjadi + apa yang bisa dilakukan (aturan "jangan pernah diam"). */
export const PESAN_PRINTER: Record<PrinterErrorCode, string> = {
  TIDAK_TERSEDIA: 'Cetak nota butuh aplikasi Cuanku versi lengkap. Di aplikasi pratinjau ini, nota tetap bisa dibagikan.',
  IZIN_DITOLAK: 'Cuanku belum diizinkan memakai Bluetooth. Izinkan "Perangkat di sekitar", lalu coba lagi.',
  IZIN_CARI_DITOLAK: 'Cuanku belum diizinkan mencari printer di sekitar. Izinkan "Perangkat di sekitar", lalu cari lagi.',
  IZIN_LOKASI_DITOLAK: 'Di HP ini, Android meminta izin Lokasi untuk mencari printer Bluetooth. Izinkan, lalu cari lagi.',
  LOKASI_MATI: 'Di HP ini, Lokasi (GPS) harus menyala untuk mencari printer. Nyalakan Lokasi, lalu cari lagi.',
  TANPA_BLUETOOTH: 'HP ini tidak punya Bluetooth, jadi tidak bisa mencetak ke printer.',
  BLUETOOTH_MATI: 'Bluetooth HP belum menyala. Nyalakan Bluetooth, lalu coba lagi.',
  GAGAL_MENCARI: 'Pencarian printer tidak bisa dimulai. Matikan lalu nyalakan Bluetooth HP, lalu cari lagi.',
  GAGAL_PAIR: 'Printer belum bisa dipasangkan dengan HP. Pastikan printer menyala dan dekat; bila diminta kode, coba 0000 atau 1234, lalu coba lagi.',
  TIDAK_MERESPONS: 'Printer tidak merespons. Pastikan printer menyala dan dekat dengan HP, lalu coba lagi.',
  TERPUTUS: 'Sambungan ke printer terputus. Pastikan printer menyala, lalu sambungkan lagi.',
  BELUM_TERSAMBUNG: 'Printer belum tersambung. Sambungkan printer dulu.',
  ALAMAT_SALAH: 'Printer ini tidak dikenali. Pilih printer lain dari daftar.',
  LAINNYA: 'Gagal mencetak. Coba lagi; bila tetap gagal, matikan lalu nyalakan printer.',
};

/** Kesalahan apa pun → kode yang dikenal (kode dari modul Kotlin dibawa di `error.code`). */
export function printerErrorCode(thrown: unknown): PrinterErrorCode {
  const code = (thrown as { code?: unknown } | null)?.code;
  return typeof code === 'string' && code in PESAN_PRINTER ? (code as PrinterErrorCode) : 'LAINNYA';
}

/**
 * Kelas utama Bluetooth yang jelas bukan printer struk: komputer, HP, audio/video (earphone, speaker, TV), keyboard/mouse,
 * jam/gelang, mainan, alat kesehatan. Nilai dari BluetoothClass.Device.Major Android. Printer melapor "Imaging" (0x0600)
 * atau tanpa kelas (0x1F00), jadi keduanya (dan kelas lain yang tidak dikenal) tetap tampil.
 */
const NON_PRINTER_CLASSES = new Set([0x0100, 0x0200, 0x0400, 0x0500, 0x0700, 0x0800, 0x0900]);

/** false bila perangkat jelas bukan printer (mis. earphone), untuk menyembunyikannya di daftar Pilih Printer. */
export function mightBePrinter(candidate: Pick<PrinterDevice, 'majorClass'>): boolean {
  return !NON_PRINTER_CLASSES.has(candidate.majorClass);
}

/**
 * Layak ditampilkan di daftar printer: bukan perangkat yang jelas bukan printer, bukan BLE saja, dan punya nama (printer
 * struk selalu menyiarkan nama, mis. "RPP02N"; yang tanpa nama umumnya jam, HP, atau sensor BLE, temuan uji 10/11/2026).
 */
export function isPrinterCandidate(candidate: Pick<PrinterDevice, 'majorClass' | 'hasName' | 'bleOnly'>): boolean {
  return candidate.hasName && !candidate.bleOnly && mightBePrinter(candidate);
}

class PrinterError extends Error {
  readonly code: PrinterErrorCode = 'TIDAK_TERSEDIA';
}

function requireNative(): NativePrinter {
  if (!native) throw new PrinterError(PESAN_PRINTER.TIDAK_TERSEDIA);
  return native;
}

/**
 * Hasil meminta izin: 'blocked' = user pernah memilih "Jangan tanya lagi", jadi Android tidak menampilkan dialog lagi
 * dan izin hanya bisa diberikan dari Pengaturan HP → Aplikasi (layar menampilkan tombol ke sana).
 */
export type PermissionResult = 'granted' | 'denied' | 'blocked';

async function requestAll(permissions: Permission[]): Promise<PermissionResult> {
  const results = await PermissionsAndroid.requestMultiple(permissions);
  const values = Object.values(results);
  if (values.every((value) => value === PermissionsAndroid.RESULTS.GRANTED)) return 'granted';
  return values.includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) ? 'blocked' : 'denied';
}

const isAndroid12Plus = () => Platform.OS === 'android' && Number(Platform.Version) >= 31;

/**
 * Izin menyambung ke printer. Android 12 ke atas meminta izin "Perangkat di sekitar" saat pertama dipakai; Android 11 ke
 * bawah sudah diizinkan sejak aplikasi dipasang.
 */
export async function ensurePrinterPermission(): Promise<PermissionResult> {
  const nativePrinter = requireNative();
  if (nativePrinter.hasPermission()) return 'granted';
  if (!isAndroid12Plus()) return 'denied';
  return requestAll(['android.permission.BLUETOOTH_CONNECT']);
}

/**
 * Izin mencari printer di sekitar ([Cari] di Pilih Printer). Android 12 ke atas: "Perangkat di sekitar" (tanpa lokasi);
 * Android 11 ke bawah: Android mewajibkan izin Lokasi untuk pencarian Bluetooth.
 */
export async function ensureScanPermission(): Promise<PermissionResult> {
  const nativePrinter = requireNative();
  if (nativePrinter.hasPermission() && nativePrinter.hasScanPermission()) return 'granted';
  if (Platform.OS !== 'android') return 'denied';
  return requestAll(
    isAndroid12Plus() ? ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT'] : ['android.permission.ACCESS_FINE_LOCATION'],
  );
}

/** Kode kesalahan untuk izin mencari yang ditolak, sesuai versi Android (pesannya berbeda). */
export const scanPermissionError = (): 'IZIN_CARI_DITOLAK' | 'IZIN_LOKASI_DITOLAK' => (isAndroid12Plus() ? 'IZIN_CARI_DITOLAK' : 'IZIN_LOKASI_DITOLAK');

/**
 * Cari perangkat Bluetooth di sekitar (±12 detik). `onFound` dipanggil per perangkat (alamat yang sama bisa dikabarkan
 * lebih dari sekali), `onFinished` saat Android selesai mencari. Hasilnya fungsi untuk menghentikan pencarian (dipanggil
 * saat halaman ditutup); aman dipanggil walau pencarian sudah selesai.
 */
export async function startScan(onFound: (device: PrinterDevice) => void, onFinished: () => void): Promise<() => void> {
  const nativePrinter = requireNative();
  let active = true;
  const subs = [
    nativePrinter.addListener('onDeviceFound', onFound),
    nativePrinter.addListener('onDiscoveryFinished', () => {
      removeListeners();
      onFinished();
    }),
  ];
  function removeListeners() {
    if (!active) return;
    active = false;
    subs.forEach((subscription) => subscription.remove());
  }
  try {
    await nativePrinter.startDiscovery();
  } catch (error) {
    removeListeners();
    throw error;
  }
  return () => {
    removeListeners();
    nativePrinter.stopDiscovery();
  };
}

/**
 * Kecepatan kirim ke printer (Log Q-192): data dikirim per potongan dengan jeda, karena printer murah yang memorinya kecil
 * bisa membuang data (gambar / nota panjang terpotong atau acak) bila dikirim terlalu cepat. Bawaan "normal" cukup untuk
 * kebanyakan printer; "lambat" / "sangat lambat" untuk printer yang hasilnya terpotong.
 */
export type WriteSpeed = 'normal' | 'lambat' | 'sangat-lambat';
export const WRITE_SPEEDS: Record<WriteSpeed, { chunk: number; pauseMs: number; label: string }> = {
  normal: { chunk: 512, pauseMs: 20, label: 'Normal' },
  lambat: { chunk: 256, pauseMs: 50, label: 'Lambat' },
  'sangat-lambat': { chunk: 128, pauseMs: 100, label: 'Sangat lambat' },
};

// Fungsi yang mengembalikan Promise dibuat async, supaya "modul belum ada" juga tiba sebagai Promise yang ditolak
// (bukan error langsung) dan ditangani di tempat yang sama dengan kesalahan printer lainnya
export const printer = {
  isEnabled: () => requireNative().isEnabled(),
  requestEnable: () => requireNative().requestEnable(),
  pairedDevices: async () => requireNative().pairedDevices(),
  connect: async (address: string) => requireNative().connect(address),
  write: async (data: Uint8Array, speed: WriteSpeed = 'normal') => requireNative().write(data, WRITE_SPEEDS[speed].chunk, WRITE_SPEEDS[speed].pauseMs),
  disconnect: async () => requireNative().disconnect(),
  connectedAddress: () => native?.connectedAddress() ?? null,
};
