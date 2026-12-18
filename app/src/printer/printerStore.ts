/**
 * Keadaan printer untuk seluruh aplikasi (T-11, spesifikasi §2.7): printer terakhir yang diingat, lebar kertas, status
 * sambungan, dan dialog yang sedang tampil (Menghubungkan / Mencetak / gagal). Dipakai Layar Nota, Detail Transaksi,
 * Pengaturan Toko, dan Pilih Printer lewat `usePrinter()`; dialognya digambar sekali di akar aplikasi (PrinterDialogs),
 * jadi alur dan pesannya sama di setiap halaman.
 *
 * Bukan React context: tindakan (sambung, cetak) dipanggil dari tombol dan tetap berjalan walau halamannya ditutup,
 * jadi keadaannya disimpan di modul ini dan halaman berlangganan lewat useSyncExternalStore.
 */
import { AppState } from 'react-native';

import { getPref, setPref } from '@/db/prefs';
import { DEFAULT_PAPER, encodeNota, encodeSample, PAPER_WIDTHS, type PaperWidth } from '@/domain/escpos';
import type { NotaLine, NotaOptions } from '@/domain/nota';
import { ensurePrinterPermission, PESAN_PRINTER, printer, printerAvailable, printerErrorCode, WRITE_SPEEDS, type PrinterErrorCode, type WriteSpeed } from './printer';

export interface SavedPrinter {
  address: string;
  name: string;
}

export type PrinterStatus = 'belum' | 'menyambung' | 'tersambung';

export type PrinterDialog =
  | { kind: 'progress'; text: string }
  | {
      kind: 'error';
      title: string;
      message: string;
      /** Ada → tombol [Coba Lagi]. */
      retry?: () => void;
      /** Izin ditolak permanen: tombol ke Pengaturan HP → Aplikasi (hanya di sana izinnya bisa diberikan). */
      openSettings?: boolean;
    };

export interface PrinterState {
  saved: SavedPrinter | null;
  paper: PaperWidth;
  /** Kecepatan kirim (Log Q-192); diubah dari alat Uji Printer bila hasil cetak printer terpotong. */
  speed: WriteSpeed;
  status: PrinterStatus;
  /** Sedang mencetak (tombol [Cetak] nonaktif supaya nota tidak tercetak dua kali). */
  printing: boolean;
  dialog: PrinterDialog | null;
}

const SAVED_KEY = 'printer.terakhir';
const PAPER_KEY = 'printer.kertas';
const SPEED_KEY = 'printer.kecepatan';
/** Aturan indikator Q-62: tampil hanya bila proses masih berjalan setelah ±0,4 detik, supaya yang cepat tidak berkedip. */
const PROGRESS_DELAY_MS = 400;

/** Printer terakhir dari penyimpanan HP; isi rusak / bentuk lama → dianggap belum ada printer (bukan error). */
export function parseSavedPrinter(raw: string | null): SavedPrinter | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedPrinter>;
    return typeof parsed.address === 'string' && parsed.address && typeof parsed.name === 'string' ? { address: parsed.address, name: parsed.name } : null;
  } catch {
    return null;
  }
}

export const parseSpeed = (raw: string | null): WriteSpeed => (raw && raw in WRITE_SPEEDS ? (raw as WriteSpeed) : 'normal');

export function parsePaper(raw: string | null): PaperWidth {
  const width = Number(raw);
  return (PAPER_WIDTHS as readonly number[]).includes(width) ? (width as PaperWidth) : DEFAULT_PAPER;
}

let state: PrinterState | null = null;
const listeners = new Set<() => void>();

/** Dibaca dari penyimpanan saat pertama dipakai (bukan saat modul dimuat), supaya tidak memperlambat buka aplikasi. */
export function getPrinterState(): PrinterState {
  state ??= {
    saved: parseSavedPrinter(getPref(SAVED_KEY)),
    paper: parsePaper(getPref(PAPER_KEY)),
    speed: parseSpeed(getPref(SPEED_KEY)),
    status: 'belum',
    printing: false,
    dialog: null,
  };
  return state;
}

export function subscribePrinter(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function update(patch: Partial<PrinterState>) {
  state = { ...getPrinterState(), ...patch };
  listeners.forEach((listener) => listener());
}

export function closePrinterDialog() {
  update({ dialog: null });
}

export function setPaper(paper: PaperWidth) {
  setPref(PAPER_KEY, String(paper));
  update({ paper });
}

export function setWriteSpeed(speed: WriteSpeed) {
  setPref(SPEED_KEY, speed);
  update({ speed });
}

/** Judul dialog gagal per kesalahan (isi pesannya dari PESAN_PRINTER). */
const TITLES: Partial<Record<PrinterErrorCode, string>> = {
  TIDAK_MERESPONS: 'Printer tidak merespons',
  GAGAL_PAIR: 'Printer belum terpasang',
  TERPUTUS: 'Sambungan printer terputus',
  IZIN_DITOLAK: 'Izin Bluetooth belum diberikan',
  BLUETOOTH_MATI: 'Bluetooth belum menyala',
  TANPA_BLUETOOTH: 'HP tanpa Bluetooth',
  TIDAK_TERSEDIA: 'Printer belum bisa dipakai',
};

function showError(code: PrinterErrorCode, retry?: () => void, openSettings?: boolean) {
  const message =
    openSettings && code === 'IZIN_DITOLAK'
      ? 'Izin "Perangkat di sekitar" pernah ditolak, jadi HP tidak menanyakannya lagi. Buka Pengaturan, pilih Izin, lalu izinkan Perangkat di sekitar.'
      : PESAN_PRINTER[code];
  // Kesalahan yang tidak bisa diperbaiki dengan mencoba lagi: tanpa [Coba Lagi]
  const canRetry = retry && code !== 'TANPA_BLUETOOTH' && code !== 'TIDAK_TERSEDIA' && !openSettings;
  update({ dialog: { kind: 'error', title: TITLES[code] ?? 'Gagal mencetak', message, retry: canRetry ? retry : undefined, openSettings } });
}

/** Jalankan `work` dengan dialog proses yang baru muncul setelah 0,4 detik (Q-62), lalu dialog ditutup. */
async function withProgress<T>(text: string, work: () => Promise<T>): Promise<T> {
  const timer = setTimeout(() => update({ dialog: { kind: 'progress', text } }), PROGRESS_DELAY_MS);
  try {
    return await work();
  } finally {
    clearTimeout(timer);
    if (getPrinterState().dialog?.kind === 'progress') update({ dialog: null });
  }
}

/**
 * Dialog sistem "Izinkan menyalakan Bluetooth?" lalu tunggu hasilnya. Android tidak mengabarkan jawabannya ke modul,
 * jadi status Bluetooth dicek tiap 0,5 detik: menyala → true; user kembali ke aplikasi dan setelah 3 detik masih mati
 * (menolak) → false. Batas 60 detik, atau 5 detik bila dialog tidak pernah tampil (aplikasi tidak pernah ditinggalkan).
 */
function turnOnBluetooth(): Promise<boolean> {
  try {
    printer.requestEnable();
  } catch {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const started = Date.now();
    let left = false;
    let backAt = 0;
    const sub = AppState.addEventListener('change', (appState) => {
      if (appState === 'active') backAt = Date.now();
      else left = true;
    });
    const timer = setInterval(() => {
      const bluetoothOn = printer.isEnabled();
      const now = Date.now();
      const refused = left && backAt > 0 && now - backAt > 3000;
      const neverShown = !left && now - started > 5000;
      if (bluetoothOn || refused || neverShown || now - started > 60000) {
        clearInterval(timer);
        sub.remove();
        resolve(bluetoothOn);
      }
    }, 500);
  });
}

/**
 * Pastikan printer bisa dipakai sekarang: modul ada (development build), izin "Perangkat di sekitar" (diminta sekali),
 * Bluetooth menyala (dialog sistem). Gagal → dialog yang menjelaskan; `retry` mengulang tindakan yang memanggilnya.
 */
export async function preparePrinter(retry?: () => void): Promise<boolean> {
  if (!printerAvailable) {
    showError('TIDAK_TERSEDIA');
    return false;
  }
  try {
    const perm = await ensurePrinterPermission();
    if (perm !== 'granted') {
      showError('IZIN_DITOLAK', retry, perm === 'blocked');
      return false;
    }
    if (!printer.isEnabled() && !(await turnOnBluetooth())) {
      showError('BLUETOOTH_MATI', retry);
      return false;
    }
    return true;
  } catch (error) {
    showError(printerErrorCode(error), retry);
    return false;
  }
}

/**
 * Sambungkan ke printer (dari Pilih Printer, [Cetak], atau otomatis saat nota dibuka). Berhasil → printer diingat.
 * `silent`: sambung otomatis saat halaman nota dibuka; tidak meminta izin / menyalakan Bluetooth dan tidak menampilkan
 * dialog apa pun (gagal → status tetap "belum tersambung"; kasir bisa menekan [Cetak] yang menyambung ulang).
 */
export async function connectPrinter(device: SavedPrinter, opt: { silent?: boolean; unpaired?: boolean } = {}): Promise<boolean> {
  const printerState = getPrinterState();
  if (printerState.status === 'menyambung') return false;
  if (opt.silent) {
    if (!printerAvailable || !printer.isEnabled()) return false;
  } else if (!(await preparePrinter(() => void connectPrinter(device)))) {
    return false;
  }
  update({ status: 'menyambung' });
  try {
    const connect = () => printer.connect(device.address);
    if (opt.silent) await connect();
    // Printer yang belum pernah dipasangkan: Android bisa meminta PIN (sekali per printer); kode umum printer struk
    // dituliskan supaya user tidak bingung (Log Q-193)
    else await withProgress(`Menghubungkan ke ${device.name}…${opt.unpaired ? ' Bila HP meminta kode, ketik 0000 atau 1234.' : ''}`, connect);
    const saved = { address: device.address, name: device.name };
    setPref(SAVED_KEY, JSON.stringify(saved));
    update({ saved, status: 'tersambung' });
    return true;
  } catch (error) {
    update({ status: 'belum' });
    if (!opt.silent) showError(printerErrorCode(error), () => void connectPrinter(device, { unpaired: opt.unpaired }));
    return false;
  }
}

/**
 * Saat Layar Nota / Detail Transaksi dibuka: cocokkan status dengan sambungan sebenarnya, lalu sambung diam-diam ke
 * printer terakhir bila belum (spesifikasi §2.7 "Printer diingat"). Tidak memunculkan dialog Bluetooth (Log Q-144).
 */
export function autoConnectPrinter() {
  const printerState = getPrinterState();
  if (!printerAvailable || !printerState.saved || printerState.status === 'menyambung') return;
  const live = printer.connectedAddress() === printerState.saved.address;
  if (live) {
    if (printerState.status !== 'tersambung') update({ status: 'tersambung' });
    return;
  }
  if (printerState.status === 'tersambung') update({ status: 'belum' });
  void connectPrinter(printerState.saved, { silent: true });
}

/**
 * Cetak byte ESC/POS ke printer terakhir. Belum tersambung → sambung dulu (dengan dialog). Sambungan ternyata putus
 * (printer sempat mati) → sambung ulang sekali lalu kirim lagi, supaya kasir cukup menekan [Cetak] satu kali.
 * true = terkirim ke printer.
 */
export async function printBytes(make: (paper: PaperWidth) => Uint8Array): Promise<boolean> {
  const printerState = getPrinterState();
  if (!printerState.saved || printerState.printing) return false;
  const saved = printerState.saved;
  const again = () => void printBytes(make);
  if (printerState.status !== 'tersambung' && !(await connectPrinter(saved))) return false;
  update({ printing: true });
  try {
    const { paper, speed } = getPrinterState();
    const data = make(paper);
    await withProgress('Mencetak nota…', async () => {
      try {
        await printer.write(data, speed);
      } catch (error) {
        if (printerErrorCode(error) !== 'TERPUTUS' && printerErrorCode(error) !== 'BELUM_TERSAMBUNG') throw error;
        update({ status: 'menyambung' });
        await printer.connect(saved.address);
        update({ status: 'tersambung' });
        await printer.write(data, speed);
      }
    });
    return true;
  } catch (thrown) {
    // Sambung ulang gagal / sambungan putus: status kembali "belum tersambung"
    if (getPrinterState().status === 'menyambung' || printerErrorCode(thrown) === 'TERPUTUS') update({ status: 'belum' });
    showError(printerErrorCode(thrown), again);
    return false;
  } finally {
    update({ printing: false });
  }
}

export const printNota = (lines: readonly NotaLine[]) => printBytes((paper) => encodeNota(lines, paper));

export const printSample = (opt: NotaOptions) => printBytes((paper) => encodeSample(opt, paper, new Date()));

/** Hanya untuk unit test: kembali ke keadaan awal (dibaca ulang dari penyimpanan). */
export function resetPrinterStoreForTest() {
  state = null;
  listeners.clear();
}
