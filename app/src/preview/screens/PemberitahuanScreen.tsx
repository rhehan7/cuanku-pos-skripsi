import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { contentStyle, useScrollEndSpace } from '@/components/layout';
import { ModeSwitch } from '@/components/ModeSwitch';
import { PreviewSection } from '@/components/PreviewSection';
import { LinkStatusBanner, StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { ALL_CMS_FEATURES, pesanFiturBerubah } from '@/domain/fitur';
import { pesanHasilCek } from '@/domain/sinkron';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { size } from '@/theme/tokens';

const ALL = ALL_CMS_FEATURES;
/** Contoh perubahan dari CMS; teksnya dibuat fungsi yang sama dengan yang dipakai aplikasi. */
const EXAMPLES = [
  { label: 'Contoh: 1 fitur berubah', after: { ...ALL, laporan: false } },
  { label: 'Contoh: 2 fitur berubah', after: { ...ALL, laporan: false, hutang: false } },
  { label: 'Contoh: 3 fitur atau lebih', after: { ...ALL, laporan: false, hutang: false, menu_tampilan: false } },
];

const STATUS_LABEL = { aktif: 'terhubung (tanpa banner)', nonaktif: 'toko nonaktif (banner kuning)', dicabut: 'HP dicabut (banner merah)' } as const;

/**
 * U-04 Pemberitahuan "Pengaturan fitur diperbarui" dan U-05 Banner HP dicabut / toko nonaktif (spesifikasi CMS).
 * Layar pratinjau: keduanya dipakai sungguhan oleh StoreLink, Dashboard, dan Pengaturan Toko.
 */
export default function PemberitahuanScreen() {
  const { t } = useAppTheme();
  // Isi berakhir di atas bilah navigasi HP + jarak lega (Log Q-383)
  const endSpace = useScrollEndSpace();
  const toast = useToast();
  const { link, checking, refresh } = useStoreLink();

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Pemberitahuan dan banner" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[contentStyle, { paddingBottom: endSpace }]}>
        <View style={{ paddingHorizontal: size.screenGutter, paddingTop: t.space.md }}>
          <ModeSwitch />
        </View>

        <PreviewSection
          title="U-04 Pemberitahuan pengaturan fitur"
          note="Muncul sebentar di bawah layar saat HP menerima pengaturan fitur baru dari CMS (otomatis atau lewat Perbarui pengaturan), lalu hilang sendiri. Tekan untuk menutup lebih cepat."
        >
          {EXAMPLES.map((e) => (
            <AppButton key={e.label} label={e.label} variant="secondary" icon="bell-outline" onPress={() => toast.show(pesanFiturBerubah(ALL, e.after), 'success')} />
          ))}
        </PreviewSection>

        <PreviewSection
          title="U-05 Banner HP dicabut (contoh)"
          note="Muncul di atas isi Dashboard, Pengaturan Toko, dan halaman lain setelah admin menekan Cabut di CMS. Tidak menghalangi kerja."
        >
          <LinkStatusBanner status="dicabut" />
        </PreviewSection>

        <PreviewSection title="U-05 Banner toko nonaktif (contoh)" note="Muncul setelah status toko diubah ke Nonaktif di CMS.">
          <LinkStatusBanner status="nonaktif" />
        </PreviewSection>

        <PreviewSection
          title="Keadaan HP ini (sungguhan)"
          note="Di CMS: tekan Cabut pada HP ini, ubah status toko ke Nonaktif, atau ubah sakelar fitur. Lalu tekan Periksa ke server sekarang (atau tunggu: otomatis saat aplikasi dibuka, saat kembali ke aplikasi, paling lambat ± 5 menit). Banner di bawah sama persis dengan yang tampil di Dashboard dan Pengaturan Toko; pemberitahuan fitur muncul di bawah layar, di halaman mana pun."
        >
          <AppText>{link ? `${link.storeName}: ${STATUS_LABEL[link.status]}` : 'Belum diaktifkan: banner tidak tampil. Aktifkan dulu di U-03.'}</AppText>
          <StoreLinkBanner />
          {link ? (
            <AppButton
              label={checking ? 'Memeriksa…' : 'Periksa ke server sekarang'}
              variant="secondary"
              icon="refresh"
              disabled={checking || link.status === 'dicabut'}
              disabledReason={checking ? 'Sedang memeriksa pengaturan terbaru…' : 'HP ini tidak lagi terhubung ke toko, jadi tidak menerima pengaturan baru. Aktifkan lagi lewat tombol di banner.'}
              onPress={async () => {
                const msg = pesanHasilCek((await refresh()).kind);
                if (msg) toast.show(msg.text, msg.error ? 'error' : undefined);
              }}
            />
          ) : (
            <AppButton label="Buka Aktivasi Toko (U-03)" variant="secondary" icon="key-outline" onPress={() => router.navigate('/u03')} />
          )}
        </PreviewSection>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
