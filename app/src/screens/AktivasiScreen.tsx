import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { preview } from '@/build/preview';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { Field } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { Notice, type NoticeTone } from '@/components/Notice';
import { PinSheet } from '@/components/PinSheet';
import { useToast } from '@/components/Toast';
import { pinEnabled, savePin } from '@/db/pin';
import { formatKode, KODE_LENGTH, kodeCount, kodeLengkap, pesanKodeDitolak, type KodeInput } from '@/domain/aktivasi';
import { isKodeError, type ActivationError } from '@/domain/sinkron';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

type Failure = { error: ActivationError; message: string };

/** Kotak pesan untuk penolakan yang bukan soal isi kode. */
const FAILURE: Record<Exclude<ActivationError, 'kode_tidak_dikenal' | 'kode_tidak_berlaku'>, { tone: NoticeTone; title?: string; retry?: boolean }> = {
  tanpa_internet: { tone: 'warning', title: 'Tidak bisa terhubung', retry: true },
  gangguan_server: { tone: 'error', retry: true },
  kuota_penuh: { tone: 'error', title: 'Kuota HP toko ini sudah penuh' },
  toko_nonaktif: { tone: 'warning' },
  terlalu_sering: { tone: 'warning' },
};


/**
 * U-03 Aktivasi Toko (spesifikasi CMS "Menghubungkan HP ke toko"): owner mengetik kode aktivasi sekali (butuh
 * internet), lalu HP menerima token, nama toko, dan pengaturan fitur dan bisa dipakai offline.
 */
export default function AktivasiScreen() {
  const { t } = useAppTheme();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  const toast = useToast();
  const { link, activate } = useStoreLink();
  const [code, setCode] = useState('');
  const [typed, setTyped] = useState<KodeInput | null>(null);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Tawaran PIN pemilik tepat setelah aktivasi (Log Q-179): kode aktivasi hanya diterima pemilik, jadi pemiliklah yang
  // paling mungkin membuat PIN pertama (menutup celah kasir membuat PIN lebih dulu). Boleh dilewati.
  const [pinOn, setPinOn] = useState(pinEnabled);
  const [makingPin, setMakingPin] = useState(false);
  const start = () => (router.canGoBack() ? router.back() : router.replace('/u01'));

  const complete = kodeLengkap(code);
  const left = KODE_LENGTH - kodeCount(code);

  const submit = async () => {
    if (!complete || checking) return;
    setChecking(true);
    setFailure(null);
    const activation = await activate(code);
    setChecking(false);
    if (activation.ok) setDone(activation.storeName);
    else setFailure({ error: activation.error, message: activation.message });
  };

  // Pesan di bawah kolom: kesalahan kode dari server → karakter yang dibuang → keterangan biasa
  const codeError = failure && isKodeError(failure.error) ? failure.message : typed?.rejected.length ? pesanKodeDitolak(typed.rejected) : null;
  const fieldMessage =
    codeError ??
    (typed?.tooLong ? 'Kode sudah lengkap (7 huruf dan angka). Ketikan berikutnya tidak dipakai.' : 'Kode berisi 7 huruf dan angka. Huruf kecil otomatis jadi besar, strip ditulis sendiri.');
  const boxFailure = failure && !isKodeError(failure.error) ? failure : null;
  const box = boxFailure ? FAILURE[boxFailure.error as keyof typeof FAILURE] : null;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Aktivasi Toko" onBack={router.canGoBack() ? () => router.back() : undefined} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[contentStyle, { paddingHorizontal: size.screenGutter, paddingTop: t.space.md, paddingBottom: endSpace, gap: t.space.lg }]}>
        {done ? (
          <View style={{ gap: t.space.lg }}>
            <Notice tone="success" title={`Toko ${done} berhasil diaktifkan`}>
              Pengaturan fitur toko sudah tersimpan di HP ini. Mulai sekarang aplikasi bisa dipakai tanpa internet.
            </Notice>
            {/*
              Dibuka dari halaman lain (banner "HP dicabut", Pengaturan Toko) → kembali ke halaman itu; dibuka pertama kali
              (tidak ada halaman di bawahnya) → Dashboard. Dulu selalu replace('/u01'), sehingga Dashboard bisa dobel di tumpukan
              halaman dan tombol Kembali menampilkan Dashboard lagi (temuan pemilik 05/11/2026).
            */}
            {pinOn ? (
              <AppButton label="Mulai pakai aplikasi" icon="arrow-right" onPress={start} />
            ) : (
              <View style={{ gap: t.space.md }}>
                <AppText variant="section" accessibilityRole="header">
                  Buat PIN pemilik sekarang?
                </AppText>
                <AppText>
                  PIN 6 angka melindungi aksi penting (batalkan dan edit transaksi, ubah harga, kurangi stok) dari orang lain, misalnya kasir. Bisa
                  juga dibuat nanti di Pengaturan Toko.
                </AppText>
                <AppButton label="Buat PIN pemilik" icon="lock-outline" onPress={() => setMakingPin(true)} />
                <AppButton label="Nanti saja" variant="secondary" onPress={start} />
              </View>
            )}
          </View>
        ) : (
          <>
            <View style={[styles.intro, { gap: t.space.sm }]}>
              <View style={[styles.badge, { borderRadius: 999 }]}>
                <Icon name="store-outline" size={40} color={colors.primary} />
              </View>
              <AppText variant="title" accessibilityRole="header" style={styles.center}>
                Hubungkan HP ini ke toko
              </AppText>
              <AppText color="onSurfaceVariant" style={styles.center}>
                Masukkan kode aktivasi dari tim Cuanku. Cukup sekali dan butuh internet; setelah itu aplikasi bisa dipakai tanpa internet.
              </AppText>
            </View>

            {link && link.status !== 'dicabut' && (
              <Notice tone="info" title={`HP ini sudah terhubung ke ${link.storeName}.`}>
                Mengaktifkan lagi dengan kode toko yang sama tidak memakai kuota HP.
              </Notice>
            )}

            <Field
              label="Kode aktivasi"
              value={code}
              placeholder="Contoh: KHR-7Q4M"
              num
              state={codeError ? 'error' : 'normal'}
              message={fieldMessage}
              onChangeText={(raw) => {
                const formatted = formatKode(raw);
                setCode(formatted.text);
                setTyped(formatted);
                setFailure(null);
              }}
              inputProps={{
                autoCapitalize: 'characters',
                autoCorrect: false,
                autoComplete: 'off',
                // Android: keyboard huruf + angka tanpa saran kata
                keyboardType: 'visible-password',
                returnKeyType: 'go',
                onSubmitEditing: submit,
              }}
            />

            {boxFailure && box && (
              <Notice
                tone={box.tone}
                title={box.title ?? boxFailure.message}
                action={box.retry ? { label: 'Coba lagi', icon: 'refresh', onPress: submit } : undefined}
              >
                {box.title ? boxFailure.message : undefined}
              </Notice>
            )}

            <AppButton
              label={checking ? 'Memeriksa kode…' : 'Aktifkan'}
              icon="check"
              disabled={checking || !complete}
              disabledReason={checking ? 'Sedang memeriksa kode ke server Cuanku…' : code ? `Kode belum lengkap: ketik ${left} huruf/angka lagi.` : 'Ketik kode aktivasi dulu.'}
              onPress={submit}
            />

            <AppText variant="caption" style={styles.center}>
              Belum punya kode? Hubungi tim Cuanku.
            </AppText>
          </>
        )}

        {/* Alat pratinjau: hanya di build pengembangan (Log Q-378) */}
        {preview && <preview.AktivasiPreview onForgotten={() => setDone(null)} />}
      </ScrollView>
      {makingPin && (
        <PinSheet
          mode="buat"
          onSuccess={async (pin) => {
            if (!pin) return;
            await savePin(pin, link?.pinResetAt ?? null);
            setMakingPin(false);
            setPinOn(true);
            toast.show('PIN pemilik dibuat. Ubah atau matikan di Pengaturan Toko.', 'success');
          }}
          onClose={() => setMakingPin(false)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { alignItems: 'center' },
  center: { textAlign: 'center' },
  badge: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryContainer },
});
