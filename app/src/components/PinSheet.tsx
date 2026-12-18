import * as ScreenCapture from 'expo-screen-capture';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { checkPin, pinEnabled, pinLockLeft } from '@/db/pin';
import { useStoreLink } from '@/sync/StoreLink';
import { pinProblem, PIN_LENGTH, waitText } from '@/domain/pin';
import { PESAN_GAGAL_CEK } from '@/domain/sinkron';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { LineIcon } from './LineIcon';
import { KeypadPanel, type ActionKeyName } from './KeypadPanel';
import { BottomSheet } from './Sheet';

/*
 * Tata letak angka seperti PIN dompet digital / m-banking dan telepon (1-2-3 di atas), bukan kalkulator (7-8-9) seperti
 * Keypad Jumlah: memasukkan PIN sudah dikenal user dari DANA/OVO/GoPay (usulan AI, Log Q-172).
 */
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
const LAYOUT: (Digit | null)[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [null, '0', null],
];

/** cek = memasukkan PIN yang ada; buat = PIN baru + ulangi; ganti = PIN lama, lalu PIN baru + ulangi. */
export type PinMode = 'cek' | 'buat' | 'ganti';
type Step = 'lama' | 'baru' | 'ulang';

const STEP_TITLE: Record<Step, string> = { lama: 'Masukkan PIN pemilik', baru: 'Buat PIN baru', ulang: 'Ulangi PIN baru' };

interface PinSheetProps {
  mode: PinMode;
  /** Untuk apa PIN diminta, mis. "untuk membatalkan transaksi" (cek), tampil di bawah judul. */
  reason?: string;
  /** cek/ganti: PIN lama benar (cek selesai). buat/ganti: `newPin` = PIN baru yang sudah diulang sama. */
  onSuccess: (newPin?: string) => void;
  onClose: () => void;
}

/**
 * Lembar PIN pemilik (Log Q-172): 6 titik + keypad angka sendiri (aturan: tidak memakai keyboard bawaan), tanpa tombol
 * Selesai: begitu 6 angka terisi langsung diperiksa. Angka tidak pernah ditampilkan. Salah → pesan sisa percobaan;
 * dikunci sementara → hitung mundur dan tombol angka menjelaskan alasannya (jangan pernah diam). [Lupa PIN?] menjelaskan
 * cara mengatur ulang lewat tim Cuanku.
 */
/*
 * Jalan pintas khusus pratinjau (pemilik 09/11/2026, Log Q-180): untuk memotret layar PIN saat melaporkan bug. Hanya bisa
 * dinyalakan di mode pengembangan (`__DEV__`, Expo Go dari Metro) lewat daftar Pratinjau, hanya di memori (mati lagi saat
 * aplikasi dibuka ulang). Di aplikasi produksi `__DEV__` = false, jadi tidak pernah berlaku.
 */
let captureAllowedForTesting = false;
export const pinCaptureAllowed = () => captureAllowedForTesting;
export function setPinCaptureForTesting(enabled: boolean) {
  if (__DEV__) captureAllowedForTesting = enabled;
}

export function PinSheet({ mode, reason, onSuccess, onClose }: PinSheetProps) {
  const { t } = useAppTheme();
  const { link, refresh } = useStoreLink();
  /*
   * Selama lembar PIN terbuka, layar tidak bisa di-screenshot / direkam / tampil di daftar aplikasi terbaru (Android
   * FLAG_SECURE, Log Q-179 f). Lembar digambar di dalam halaman (`inline`), bukan Modal, karena jendela Modal Android tidak
   * ikut terlindung (temuan pemilik di rekaman layar, Log Q-180). Hanya di HP: pustakanya tidak ada di web.
   */
  useEffect(() => {
    if (Platform.OS === 'web' || captureAllowedForTesting) return;
    ScreenCapture.preventScreenCaptureAsync('pin').catch(() => {});
    return () => {
      ScreenCapture.allowScreenCaptureAsync('pin').catch(() => {});
    };
  }, []);
  const [checkingReset, setCheckingReset] = useState(false);
  // [Lupa PIN?] → [Periksa sekarang]: pemilik yang sedang dihubungi tim Cuanku tidak perlu menunggu cek berkala (Log Q-180)
  const checkReset = async () => {
    setCheckingReset(true);
    const status = await refresh();
    setCheckingReset(false);
    if (!pinEnabled()) {
      // Pemberitahuan "PIN sudah diatur ulang" muncul dari sinkron; lembar ditutup karena PIN sudah tidak ada
      onClose();
      return;
    }
    setMessage({
      text:
        status.kind === 'gagal'
          ? PESAN_GAGAL_CEK
          : 'Belum ada atur ulang PIN dari tim Cuanku untuk toko ini. Periksa lagi setelah tim Cuanku memberi tahu.',
      error: true,
    });
  };
  const [step, setStep] = useState<Step>(mode === 'buat' ? 'baru' : 'lama');
  const [digits, setDigitsState] = useState('');
  // Isi terbaru juga di ref: ketukan cepat beruntun membaca isi terakhir, bukan isi saat layar terakhir digambar
  const latest = useRef('');
  const setDigits = (next: string) => {
    latest.current = next;
    setDigitsState(next);
  };
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [forgot, setForgot] = useState(false);
  // PIN baru langkah pertama, untuk dibandingkan dengan ulangan (hanya di memori lembar ini)
  const first = useRef('');
  // Pemeriksaan PIN berjalan (sidik dihitung async): ketukan diabaikan sampai selesai
  const busy = useRef(false);
  const [lockLeft, setLockLeft] = useState(() => (mode === 'buat' ? 0 : pinLockLeft()));

  // Hitung mundur kunci sementara, diperbarui tiap detik hanya selama terkunci
  useEffect(() => {
    if (lockLeft <= 0) return;
    const timer = setInterval(() => setLockLeft(pinLockLeft()), 1000);
    return () => clearInterval(timer);
  }, [lockLeft]);

  const finish = async (pin: string) => {
    if (step === 'lama') {
      busy.current = true;
      const checkResult = await checkPin(pin);
      busy.current = false;
      setDigits('');
      if (!checkResult.ok) {
        setMessage({ text: checkResult.message, error: true });
        setLockLeft(checkResult.lockedFor);
        return;
      }
      if (mode === 'cek') {
        onSuccess();
        return;
      }
      setStep('baru');
      setMessage(null);
      return;
    }
    if (step === 'baru') {
      const problem = pinProblem(pin);
      setDigits('');
      if (problem) {
        setMessage({ text: problem, error: true });
        return;
      }
      first.current = pin;
      setStep('ulang');
      setMessage(null);
      return;
    }
    // Ulangi: harus sama dengan PIN baru; bila tidak, mulai lagi dari PIN baru
    setDigits('');
    if (pin !== first.current) {
      first.current = '';
      setStep('baru');
      setMessage({ text: 'PIN yang diulang tidak sama. Buat PIN baru lagi dari awal.', error: true });
      return;
    }
    onSuccess(pin);
  };

  const onKey = (key: Digit | ActionKeyName): string | null => {
    if (busy.current) return null;
    if (lockLeft > 0) return `PIN dikunci sementara. Coba lagi dalam ${waitText(lockLeft)}.`;
    if (key === 'hapus') {
      setDigits(latest.current.slice(0, -1));
      return null;
    }
    if (key === 'kosongkan') {
      setDigits('');
      return null;
    }
    if (latest.current.length >= PIN_LENGTH) return null;
    const next = latest.current + key;
    setDigits(next);
    if (next.length === PIN_LENGTH) finish(next);
    return null;
  };

  const subtitle =
    step === 'lama'
      ? (reason ?? 'Masukkan 6 angka PIN pemilik.')
      : step === 'baru'
        ? '6 angka yang mudah Anda ingat, tetapi sulit ditebak orang lain. Jangan beri tahu kasir.'
        : 'Ketik sekali lagi 6 angka yang sama.';
  const shown = lockLeft > 0 ? { text: `PIN dikunci sementara karena salah berkali-kali. Coba lagi dalam ${waitText(lockLeft)}.`, error: true } : message;

  return (
    <BottomSheet inline visible title={STEP_TITLE[step]} onClose={onClose} dock={<KeypadPanel<Digit> layout={LAYOUT} onKey={onKey} hintScope={step} compact />}>
      <View style={{ gap: t.space.md }}>
        <AppText color="onSurfaceVariant">{subtitle}</AppText>
        {/* Titik isi PIN: angka tidak pernah ditampilkan; pembaca layar mendengar jumlah angka yang sudah terisi */}
        <View accessible accessibilityLabel={`${digits.length} dari ${PIN_LENGTH} angka terisi`} accessibilityLiveRegion="polite" style={[styles.dots, { gap: t.space.md }]}>
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <View key={i} style={[styles.dot, { borderColor: colors.primary, backgroundColor: i < digits.length ? colors.primary : 'transparent' }]} />
          ))}
        </View>
        {shown && (
          <View style={[styles.row, { gap: t.space.xs }]} accessibilityLiveRegion="polite">
            <LineIcon name={shown.error ? 'alert-circle-outline' : 'information-outline'} color={shown.error ? colors.error : colors.onSurfaceVariant} />
            <AppText variant="caption" style={[styles.flex, { color: shown.error ? colors.error : colors.onSurfaceVariant }]}>
              {shown.text}
            </AppText>
          </View>
        )}
        {step === 'lama' &&
          (forgot ? (
            <View style={{ gap: t.space.sm }}>
              <AppText variant="caption" color="onSurfaceVariant">
                PIN hanya bisa diatur ulang oleh tim Cuanku. Hubungi tim Cuanku; setelah identitas Anda dicek, PIN dihapus dari pusat
                saat HP ini tersambung internet. Lalu buat PIN baru di Pengaturan Toko.
              </AppText>
              {link && (
                <AppButton
                  label={checkingReset ? 'Memeriksa…' : 'Sudah diatur ulang? Periksa sekarang'}
                  variant="secondary"
                  icon="refresh"
                  disabled={checkingReset}
                  disabledReason="Sedang memeriksa ke tim Cuanku…"
                  reasonBelow={false}
                  onPress={checkReset}
                />
              )}
            </View>
          ) : (
            <AppButton label="Lupa PIN?" variant="text" compact onPress={() => setForgot(true)} />
          ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', paddingVertical: 8 },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
});
