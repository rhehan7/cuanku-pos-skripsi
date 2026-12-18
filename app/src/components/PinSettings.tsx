import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

import { pinEnabled, pinRemember, removePin, savePin, setPinRemember, subscribePin } from '@/db/pin';
import { PIN_REMEMBER_OPTIONS, rememberLabel, type PinRemember } from '@/domain/pin';
import { PESAN_GAGAL_CEK } from '@/domain/sinkron';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { PickerField } from './PickerField';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { useEqualButtons } from './useEqualButtons';
import type { OwnerPin } from './useOwnerPin';

/** Aksi yang meminta PIN saat menyala (Log Q-172), disebut apa adanya supaya pemilik tahu apa yang dilindungi. */
const PROTECTED = 'membatalkan dan mengedit transaksi, menghapus produk, mengurangi stok, mengubah harga, serta mengubah QRIS dan MDR';

const REMEMBER_NOTE: Record<PinRemember, string> = {
  0: 'Paling aman bila HP juga dipegang kasir.',
  5: 'Setelah PIN benar, tidak ditanya lagi selama 5 menit. Dilupakan saat aplikasi ditinggalkan.',
  15: 'Setelah PIN benar, tidak ditanya lagi selama 15 menit. Dilupakan saat aplikasi ditinggalkan.',
};

/**
 * Bagian "PIN pemilik" di Pengaturan Toko (Log Q-102, Q-172): bawaan mati. Menyalakan = buat PIN 6 angka + ulangi.
 * Saat menyala: pilihan "Tanya PIN" (setiap kali / diingat 5 / 15 menit, pemilik: "bisa diatur"), [Ganti PIN], [Matikan
 * PIN]; ketiganya selalu meminta PIN (kasir tidak bisa mematikan atau mengubahnya). Lupa PIN → tim Cuanku (CMS).
 * Isi kelompoknya saja; judul kelompok dari halaman. `pin` = gerbang PIN milik halaman Pengaturan Toko (lembar PIN-nya
 * digambar di akar halaman). Keadaan dibaca langsung dari penyimpanan PIN dan ikut berubah seketika, termasuk saat PIN
 * diatur ulang dari CMS selagi halaman ini terbuka (pemilik 09/11/2026, Log Q-180).
 */
export function PinSettings({ pin }: { pin: OwnerPin }) {
  const { t } = useAppTheme();
  const toast = useToast();
  const equal = useEqualButtons();
  const { link, refresh } = useStoreLink();
  const [checkingReset, setCheckingReset] = useState(false);
  // Cek atur ulang PIN dari CMS sekarang. Berhasil → bagian ini langsung berganti ke "Mati" + pemberitahuan dari sinkron;
  // belum ada / gagal → dijelaskan (jangan pernah diam)
  const checkReset = async () => {
    setCheckingReset(true);
    const status = await refresh();
    setCheckingReset(false);
    if (!pinEnabled()) return;
    toast.show(
      status.kind === 'gagal'
        ? PESAN_GAGAL_CEK
        : 'Belum ada atur ulang PIN dari tim Cuanku untuk toko ini. PIN Anda tetap berlaku.',
      status.kind === 'gagal' ? 'error' : 'info',
    );
  };
  const enabled = useSyncExternalStore(subscribePin, pinEnabled);
  const remember = useSyncExternalStore(subscribePin, pinRemember);

  const created = async (newPin: string) => {
    const wasOn = enabled;
    await savePin(newPin, link?.pinResetAt ?? null);
    toast.show(wasOn ? 'PIN pemilik diganti.' : 'PIN pemilik dinyalakan.', 'success');
  };

  return (
    <>
      {enabled ? (
        <>
          <Status icon="lock-outline" title="PIN menyala" text={`PIN diminta saat ${PROTECTED}.`} />
          {/* Kolom pilihan ▼ (Pengaturan Toko ringkas, Log Q-307) */}
          <PickerField<string>
            label="Tanya PIN"
            placeholder="Pilih kapan PIN ditanya"
            sheetTitle="Tanya PIN"
            message={REMEMBER_NOTE[remember]}
            value={String(remember)}
            onChange={(value) =>
              pin.guard(
                'untuk mengubah pengaturan PIN',
                () => {
                  const remember = Number(value) as PinRemember;
                  setPinRemember(remember);
                  toast.show(`Tanya PIN: ${rememberLabel(remember)}.`);
                },
                { always: true },
              )
            }
            options={PIN_REMEMBER_OPTIONS.map((option) => ({ value: String(option), label: rememberLabel(option), description: REMEMBER_NOTE[option] }))}
          />
          {/* [Ganti PIN] [Matikan PIN] sebaris, sama tinggi (pemilik 19/11/2026, Log Q-313: lebih ringkas); isian kiri-kanan
              lebih kecil supaya label + ikon tetap satu baris di HP 360 */}
          <View style={[styles.row, { gap: t.space.sm }]}>
            <View style={styles.flex}>
              <AppButton label="Ganti PIN" variant="secondary" icon="lock-reset" paddingX={t.space.sm} minHeight={equal.minHeight} onLabelLayout={equal.track('ganti')} onPress={() => pin.change(created)} />
            </View>
            <View style={styles.flex}>
              <AppButton
                label="Matikan PIN"
                variant="dangerOutline"
                icon="lock-open-variant-outline"
                paddingX={t.space.sm}
                minHeight={equal.minHeight}
                onLabelLayout={equal.track('matikan')}
                onPress={() =>
                  pin.guard(
                    'untuk mematikan PIN',
                    () => {
                      removePin();
                      toast.show('PIN pemilik dimatikan. Aksi penting tidak lagi meminta PIN.');
                    },
                    { always: true },
                  )
                }
              />
            </View>
          </View>
          <AppText variant="caption">Lupa PIN? Hubungi tim Cuanku. PIN diatur ulang setelah identitas Anda dicek.</AppText>
          {/* Pemilik yang sedang dihubungi tim Cuanku tidak perlu menunggu cek berkala (pemilik 09/11/2026, Log Q-184) */}
          {link && (
            <AppButton
              label={checkingReset ? 'Memeriksa…' : 'Sudah diatur ulang? Periksa sekarang'}
              variant="text"
              icon="refresh"
              disabled={checkingReset}
              disabledReason="Sedang memeriksa ke tim Cuanku…"
              reasonBelow={false}
              onPress={checkReset}
            />
          )}
        </>
      ) : (
        <>
          <Status icon="lock-open-variant-outline" title="PIN mati" text={`Siapa pun yang memegang HP ini bisa ${PROTECTED} tanpa PIN.`} />
          <AppButton label="Nyalakan PIN" variant="secondary" icon="lock-outline" onPress={() => pin.create(created)} />
        </>
      )}
    </>
  );
}

/**
 * Keadaan PIN (pemilik 28/11/2026, Log Q-409): baris pendek ikon gembok + "PIN menyala"/"PIN mati" (satu baris, ikon di
 * tengahnya), lalu keterangan rata kiri di bawahnya. Dulu ikon menempel pada kalimat panjang sehingga seluruh paragraf
 * menjorok dan keadaannya ("Menyala.") tenggelam di awal kalimat.
 */
function Status({ icon, title, text }: { icon: 'lock-outline' | 'lock-open-variant-outline'; title: string; text: string }) {
  const { t } = useAppTheme();
  return (
    <View style={{ gap: t.space.xs }}>
      <View style={[styles.statusRow, { gap: t.space.sm }]}>
        <Icon name={icon} size={22} color={colors.onSurface} />
        <AppText variant="bodyStrong" style={styles.flex}>
          {title}
        </AppText>
      </View>
      <AppText color="onSurfaceVariant">{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  // Baris keadaan satu baris: ikon gembok di tengah tinggi teks
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
});
