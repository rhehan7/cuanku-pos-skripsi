import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IS_THESIS_EDITION, ownerPin } from '@/build/edition';
import { APP_VARIANT, hasUatTools } from '@/build/variant';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ErrorReportButton } from '@/components/ErrorReportButton';
import { defaultVibration } from '@/components/feedback';
import { Field } from '@/components/Field';
import { PhotoSourceSheet } from '@/components/PhotoPicker';
import { PickerField } from '@/components/PickerField';
import { QrisImage } from '@/components/QrisImage';
import { FontSizeChoice } from '@/components/FontSizeChoice';
import { VibrationChoice, vibrationLabel } from '@/components/VibrationChoice';
import { LineIcon } from '@/components/LineIcon';
import { KeypadFormScroll, useKeypadForm, type Amount } from '@/components/KeypadForm';
import { SectionCard } from '@/components/SectionCard';
import { SettingSwitch } from '@/components/SettingSwitch';
import { RupiahField } from '@/components/RupiahField';
import { FirstScreenSections } from '@/components/FirstScreenSections';
import { StoreLinkBanner } from '@/components/StoreLinkBanner';
import { useToast } from '@/components/Toast';
import { useEqualButtons } from '@/components/useEqualButtons';
import { useOwnerPin } from '@/components/useOwnerPin';
import { HintSetting } from '@/components/HintSetting';
import { ModeChoice } from '@/components/ModeChoice';
import { ALL_CMS_FEATURES, hiddenSettings, settingsMenus } from '@/domain/fitur';
import { roundingExamples } from '@/domain/pengaturan-harga';
import { persenValue } from '@/domain/persen';
import { formatRupiah } from '@/domain/rupiah';
import { pesanHasilCek } from '@/domain/sinkron';
import { formatTanggalJam } from '@/domain/tanggal';
import { deletePhoto } from '@/db/foto';
import { loadMdrText, loadNotaSettings, loadPriceSettings, loadQris, saveMdrText, saveNotaSettings, savePriceSettings, saveQris, type QrisSetting } from '@/db/pengaturan';
import { unprintableNotaChars } from '@/domain/escpos';
import { NOTA_FOOTER, notaOptions, notaStoreName, type NotaSettings } from '@/domain/nota';
import { unprintableMessage } from '@/domain/produk-baru';
import type { PriceSettings } from '@/domain/harga-paket';
import { PrinterSettings } from '@/printer/usePrinter';
import { appVersion } from '@/sync/perangkat';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

type Rounding = 'mati' | 'item' | 'total';
type Direction = 'atas' | 'terdekat';
type Wholesale = 'sisa' | 'semua';

const ROUNDING_LABEL: Record<Rounding, string> = { mati: 'Mati', item: 'Per item', total: 'Per total transaksi' };
const DIRECTION_LABEL: Record<Direction, string> = { atas: 'Ke atas', terdekat: 'Ke terdekat' };

// Isian MDR dimulai dari nilai tersimpan di HP (bawaan 0, spesifikasi D)
const mdrInitial = (): Record<'mdr', Amount> => ({ mdr: { entry: { text: loadMdrText(), replace: false }, unit: 'persen' } });

/**
 * U-02 Pengaturan Toko (spesifikasi D, B.4, CMS Web — konsep). Satu halaman berkelompok, tanpa submenu berlapis
 * (user awam). Setiap perubahan langsung tersimpan dan diberi tahu lewat toast ("jangan pernah diam").
 */
export default function SettingsScreen() {
  const { mode, t } = useAppTheme();
  const toast = useToast();
  const { link, checking, refresh } = useStoreLink();
  // PIN pemilik (Log Q-172): harga, QRIS, MDR, dan pengaturan PIN meminta PIN bila menyala
  const pin = useOwnerPin();
  // Bagian yang menunya dimatikan di CMS disembunyikan; nilainya tetap berlaku (Peta CMS)
  const features = link?.features ?? ALL_CMS_FEATURES;
  const menus = settingsMenus(features);
  const hidden = hiddenSettings(features);
  // Pengaturan nota tersimpan di HP (Log Q-215 A): Nama di nota terpisah dari nama toko di CMS (tidak dikirim ke CMS)
  const [nota, setNota] = useState(loadNotaSettings);
  const saveNota = (patch: Partial<NotaSettings>) => setNota(saveNotaSettings(patch));
  const [storeName, setStoreName] = useState(() => notaStoreName(nota.name, link?.storeName));
  const [closing, setClosing] = useState(nota.footer);
  /*
   * Selesai mengetik nama:
   * - edisi lengkap ("Nama di nota"): kosong → kembali ke nama toko dari CMS (dijelaskan); sama dengan nama CMS → tidak
   *   disimpan sebagai nama sendiri, supaya tetap ikut bila tim Cuanku mengganti nama toko;
   * - edisi skripsi ("Nama toko", tanpa CMS, Log Q-433): nama ini juga judul Dashboard; kosong → kembali ke nama sebelumnya,
   *   bukan ke nama bawaan, supaya user UAT dari toko lain tidak tiba-tiba melihat nama toko Pak Huri.
   */
  // Karakter yang tercetak "?" di printer (audit menyeluruh 10/12/2026): ditolak saat selesai mengetik, dijelaskan di kolomnya
  const storeNameBad = unprintableNotaChars(storeName);
  const closingBad = unprintableNotaChars(closing);
  const finishStoreName = () => {
    const typed = storeName.trim();
    if (storeNameBad.length) {
      const before = notaStoreName(nota.name, link?.storeName);
      setStoreName(before);
      toast.show(`${unprintableMessage(storeNameBad)} Nama kembali ke: ${before}.`, 'error');
      return;
    }
    const cmsName = notaStoreName(null, link?.storeName);
    const shownBefore = notaStoreName(nota.name, link?.storeName);
    const next = typed && typed !== cmsName ? typed : null;
    if (!typed) {
      const restored = IS_THESIS_EDITION ? shownBefore : cmsName;
      setStoreName(restored);
      toast.show(IS_THESIS_EDITION ? `Nama toko wajib diisi, jadi kembali ke: ${restored}.` : `Nama di nota kosong, jadi kembali ke nama toko: ${cmsName}.`, 'info');
      // Edisi skripsi: nama sebelumnya tetap tersimpan. Edisi lengkap: nama sendiri dihapus (null) → ikut nama CMS lagi
      if (IS_THESIS_EDITION) return;
    } else if (typed !== shownBefore) {
      toast.show(IS_THESIS_EDITION ? 'Nama toko disimpan.' : 'Nama di nota disimpan.', 'success');
    }
    if (next !== nota.name) saveNota({ name: next });
  };
  const finishClosing = () => {
    const typed = closing.trim();
    if (closingBad.length) {
      setClosing(nota.footer);
      toast.show(`${unprintableMessage(closingBad)} Teks penutup kembali ke: ${nota.footer}.`, 'error');
      return;
    }
    if (!typed) {
      setClosing(NOTA_FOOTER);
      toast.show(`Teks penutup kosong, jadi kembali ke "${NOTA_FOOTER}".`, 'info');
      if (nota.footer !== NOTA_FOOTER) saveNota({ footer: NOTA_FOOTER });
    } else if (typed !== nota.footer) {
      saveNota({ footer: typed });
      toast.show('Teks penutup nota disimpan.', 'success');
    }
  };
  // Pengaturan harga tersimpan di HP dan dipakai semua halaman harga (Log Q-100); transaksi lama menyimpan pengaturannya sendiri
  const [price, setPrice] = useState(loadPriceSettings);
  const { rounding, direction, defaultMode: wholesale } = price;
  const changePrice = (patch: Partial<PriceSettings>) => {
    const next = { ...price, ...patch };
    setPrice(next);
    savePriceSettings(next);
  };
  // Gambar QRIS toko tersimpan di HP; menentukan cara bayar QRIS terbuka
  const [qris, setQrisState] = useState(loadQris);
  const [choosingQris, setChoosingQris] = useState(false);
  // Ganti / hapus gambar QRIS: file foto QRIS lama dibuang setelah yang baru tersimpan
  const setQris = (next: QrisSetting) => {
    const old = qris;
    saveQris(next);
    setQrisState(next);
    if (old?.kind === 'foto' && (next?.kind !== 'foto' || next.uri !== old.uri)) deletePhoto(old.uri);
  };
  const [confirmRemoveQris, setConfirmRemoveQris] = useState(false);
  const qrisButtons = useEqualButtons();

  // MDR QRIS lewat keypad persen; disimpan (dan diberi tahu) saat keypad ditutup
  const [mdrStart] = useState(mdrInitial);
  // MDR tersimpan saat keypad ditutup dan tidak ada tombol simpan, jadi tombol penutupnya tetap "✓ Selesai" (Log Q-321)
  const form = useKeypadForm(mdrStart, undefined, { closeLabel: { label: 'Selesai', icon: 'check' } });
  const mdrText = form.amounts.mdr.entry.text || '0';
  const mdrOpen = form.active === 'mdr';
  const savedMdr = useRef(mdrStart.mdr.entry.text);
  useEffect(() => {
    if (mdrOpen || mdrText === savedMdr.current) return;
    savedMdr.current = mdrText;
    // Koma di akhir ("1,") dibuang supaya nilai tersimpan rapi
    saveMdrText(mdrText.replace(/,$/, ''));
    toast.show(`MDR QRIS disimpan: ${mdrText.replace(/,$/, '')}%`);
  }, [mdrOpen, mdrText, toast]);

  const newOnly = 'Berlaku untuk transaksi baru.';
  // Pilihan harga (kolom pilihan ▼, Log Q-307): keterangan pilihan yang dipakai tampil di bawah kolom, semua keterangan di
  // lembar pilihan. Contoh lengkap mengikuti arah pembulatan yang dipilih (pemilik 02/11/2026, Log Q-70/Q-71)
  const roundingOptions: { value: Rounding; label: string; description: string }[] = [
    { value: 'mati', label: 'Mati', description: 'Harga tidak dibulatkan. Contoh: total 167.200 tetap 167.200.' },
    { value: 'item', label: 'Per item', description: `Harga setiap barang dibulatkan. Contoh harga barang: ${roundingExamples(18000, direction)}.` },
    { value: 'total', label: 'Per total transaksi', description: `Hanya total akhir yang dibulatkan, harga tiap barang tidak. Contoh total: ${roundingExamples(167000, direction)}.` },
  ];
  const directionOptions: { value: Direction; label: string; description: string }[] = [
    { value: 'atas', label: 'Ke atas', description: `Selalu naik ke 500 atau ribuan berikutnya. Contoh: ${roundingExamples(5000, 'atas')}.` },
    { value: 'terdekat', label: 'Ke terdekat', description: `Naik atau turun ke 500 atau ribuan terdekat. Contoh: ${roundingExamples(5000, 'terdekat')}.` },
  ];
  // Nama cara hitung sama dengan kartu hasil P-05 (template pemilik 02/11/2026, Log Q-68); nama "Harga paket + sisanya
  // eceran" dan keterangan yang lebih jelas (pemilik 02/11/2026, Log Q-71)
  const wholesaleOptions: { value: Wholesale; label: string; description: string }[] = [
    {
      value: 'sisa',
      label: 'Harga paket + sisanya eceran',
      description: 'Jumlah beli dihitung dengan harga paket dulu. Sisa yang tidak cukup satu paket dihitung dengan harga eceran. Contoh kopi 13 pcs: paket 10 pcs Rp18.000 + sisa 3 pcs × Rp2.000 = Rp24.000.' },
    {
      value: 'semua',
      label: 'Harga paket (grosir) untuk seluruh jumlah beli',
      description: 'Seluruh jumlah beli dihitung dengan harga per pcs dari paket terbesar yang tercapai. Contoh kopi 13 pcs: 13 × Rp1.800 (harga per pcs paket 10 pcs) = Rp23.400 sebelum dibulatkan.' },
  ];

  const syncNow = async () => {
    const pinStatus = await refresh();
    // 'baru': pemberitahuan U-04 dari StoreLink; 'belum': tombol tidak tampil
    const msg = pesanHasilCek(pinStatus.kind);
    if (msg) toast.show(msg.text, msg.error ? 'error' : undefined);
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right']}>
      <AppHeader title="Pengaturan Toko" onBack={() => router.back()} />
      <KeypadFormScroll form={form}>
        <View style={{ paddingHorizontal: size.screenGutter, gap: t.space.lg, paddingTop: t.space.md }}>
          <StoreLinkBanner />
          {/* Bagian yang terlihat di layar pertama digambar langsung (diukur, untuk ukuran layar apa pun); sisanya setelah
              animasi masuk selesai (pemilik 01/12/2026, Log Q-439) */}
          <FirstScreenSections
            gap={t.space.lg}
            sections={[
              { key: 'tampilan', node: (
            <Group title="Tampilan di HP ini" note="Hanya untuk HP ini. HP lain diatur sendiri.">
              {menus.tampilan && (
                <>
                  <AppText variant="bodyStrong">Tampilan</AppText>
                  {/* Pesan menyebut getar yang ikut berubah, supaya perubahannya tidak diam-diam (Log Q-361) */}
                  <ModeChoice
                    onChanged={(pickedMode) => toast.show(`Tampilan diganti ke ${pickedMode === 'klasik' ? 'Klasik' : 'Modern'}. Getar saat menekan: ${vibrationLabel(defaultVibration(pickedMode))}.`)}
                  />
                </>
              )}
              {/* Pilihan selain Tampilan = kolom pilihan ▼ (pemilik 19/11/2026, Log Q-307: halaman lebih ringkas). Tampilan tetap
                  kartu bergambar karena membantu user melihat beda Klasik dan Modern */}
              <FontSizeChoice />
              {/* Getar saat menekan (pemilik 18/11/2026, Log Q-290): pilihan tingkat, langsung dicobakan */}
              {/* key = tampilan: dibaca ulang setelah tampilan diganti (getarnya ikut disetel ke bawaan tampilan baru, Log Q-361) */}
              <VibrationChoice key={mode} onChanged={(label) => toast.show(`Getar saat menekan: ${label}.`)} />
              <HintSetting onChanged={(label) => toast.show(`Petunjuk penggunaan: ${label}.`)} />
            </Group>
              ) },
              // Edisi skripsi tanpa PIN pemilik (Log Q-412)
              ownerPin ? { key: 'pin', node: (
              <Group title="PIN pemilik" note="Supaya aksi penting tidak bisa dilakukan orang lain, misalnya kasir.">
                <ownerPin.PinSettings pin={pin} />
              </Group>
              ) } : null,
              // Backup otomatis & Google Drive ada di halaman Backup & Restore (pindah dari sini, pemilik 28/11/2026, Log Q-403)
              menus.pembulatan || menus.grosir ? { key: 'harga', node: (
              <Group title="Harga" note={newOnly + ' Transaksi lama tidak berubah.'}>
                {menus.pembulatan && (
                  <>
                    <PickerField<Rounding>
                      label="Pembulatan harga"
                      placeholder="Pilih pembulatan"
                      sheetTitle="Pembulatan harga"
                      message={roundingOptions.find((roundingOption) => roundingOption.value === rounding)?.description}
                      value={rounding}
                      onChange={(value) =>
                        pin.guard('untuk mengubah pembulatan harga', () => {
                          changePrice({ rounding: value });
                          toast.show(`Pembulatan diubah ke ${ROUNDING_LABEL[value]}. ${newOnly}`);
                        })
                      }
                      options={roundingOptions}
                    />
                    {/* Arah disembunyikan bila pembulatan Mati (spesifikasi D) */}
                    {rounding !== 'mati' && (
                      <>
                        <PickerField<Direction>
                          label="Arah pembulatan"
                          placeholder="Pilih arah"
                          sheetTitle="Arah pembulatan"
                          message={directionOptions.find((directionOption) => directionOption.value === direction)?.description}
                          value={direction}
                          onChange={(value) =>
                            pin.guard('untuk mengubah arah pembulatan', () => {
                              changePrice({ direction: value });
                              toast.show(`Arah pembulatan diubah ke ${DIRECTION_LABEL[value]}. ${newOnly}`);
                            })
                          }
                          options={directionOptions}
                        />
                      </>
                    )}
                  </>
                )}
                {menus.grosir && (
                  <>
                    <PickerField<Wholesale>
                      label="Cara hitung harga grosir"
                      placeholder="Pilih cara hitung"
                      sheetTitle="Cara hitung harga grosir"
                      message={wholesaleOptions.find((wholesaleOption) => wholesaleOption.value === wholesale)?.description}
                      value={wholesale}
                      onChange={(value) =>
                        pin.guard('untuk mengubah cara hitung grosir', () => {
                          changePrice({ defaultMode: value });
                          toast.show(`Cara hitung grosir diubah. ${newOnly}`);
                        })
                      }
                      options={wholesaleOptions}
                    />
                  </>
                )}
              </Group>
              ) } : null,
              menus.notaPrinter ? { key: 'nota', node: (
              <Group title="Nota dan printer">
                {/* Urutan mengikuti isi nota dari atas ke bawah: nama toko, rincian hemat, penutup (pemilik 12/11/2026) */}
                <Field
                  label={IS_THESIS_EDITION ? 'Nama toko' : 'Nama di nota'}
                  required
                  value={storeName}
                  onChangeText={setStoreName}
                  onBlur={finishStoreName}
                  state={storeNameBad.length ? 'error' : 'normal'}
                  // Edisi skripsi tanpa CMS/tim Cuanku: nama ini juga judul Dashboard (Log Q-433)
                  message={
                    storeNameBad.length
                      ? unprintableMessage(storeNameBad)
                      : IS_THESIS_EDITION
                        ? 'Tampil di Dashboard dan dicetak tebal di bagian atas nota.'
                        : 'Dicetak tebal di bagian atas nota. Nama resmi toko diatur tim Cuanku.'
                  }
                />
                <SettingSwitch
                  label="Tampilkan rincian hemat di nota"
                  description="Pembeli melihat berapa yang dihemat dari harga paket."
                  value={nota.showSavings}
                  onChange={(picked) => {
                    saveNota({ showSavings: picked });
                    toast.show(picked ? 'Rincian hemat akan dicetak di nota.' : 'Rincian hemat tidak dicetak di nota.');
                  }}
                />
                <Field
                  label="Teks penutup nota"
                  value={closing}
                  onChangeText={setClosing}
                  onBlur={finishClosing}
                  state={closingBad.length ? 'error' : 'normal'}
                  message={closingBad.length ? unprintableMessage(closingBad) : 'Dicetak di baris paling bawah nota.'}
                />
                <PrinterSettings nota={notaOptions(nota, link?.storeName)} />
              </Group>
              ) } : null,
              menus.qris ? { key: 'qris', node: (
              <Group title="QRIS">
                <AppText variant="bodyStrong">Gambar QRIS toko</AppText>
                {qris ? (
                  <>
                    <QrisImage qris={qris} size={140} />
                    {/* [Ganti gambar] [Hapus gambar] sebaris, sama tinggi (pemilik 19/11/2026, Log Q-313: lebih ringkas); "QRIS" cukup
                        di judul bagian, pembaca layar tetap mendengar nama lengkapnya */}
                    <View style={[styles.row, { gap: t.space.sm }]}>
                      <View style={styles.flex}>
                        <AppButton
                          label="Ganti gambar"
                          accessibilityLabel="Ganti gambar QRIS"
                          variant="secondary"
                          icon="image-edit-outline"
                          paddingX={t.space.sm}
                          minHeight={qrisButtons.minHeight}
                          onLabelLayout={qrisButtons.track('ganti')}
                          onPress={() => pin.guard('untuk mengganti gambar QRIS', () => setChoosingQris(true))}
                        />
                      </View>
                      <View style={styles.flex}>
                        <AppButton
                          label="Hapus gambar"
                          accessibilityLabel="Hapus gambar QRIS"
                          variant="dangerOutline"
                          icon="trash-can-outline"
                          paddingX={t.space.sm}
                          minHeight={qrisButtons.minHeight}
                          onLabelLayout={qrisButtons.track('hapus')}
                          onPress={() => pin.guard('untuk menghapus gambar QRIS', () => setConfirmRemoveQris(true))}
                        />
                      </View>
                    </View>
                  </>
                ) : (
                  <>
                    <StatusLine
                      icon="alert-outline"
                      text="Belum diatur. Selama belum diatur, cara bayar QRIS tidak bisa dipilih saat transaksi."
                      warning
                    />
                    <AppButton
                      label="Atur gambar QRIS"
                      variant="secondary"
                      icon="qrcode-plus"
                      onPress={() => pin.guard('untuk mengatur gambar QRIS', () => setChoosingQris(true))}
                    />
                  </>
                )}
                <View ref={form.fieldRef('mdr')}>
                  <RupiahField
                    kind="persen"
                    label="Persentase MDR QRIS"
                    message={`Potongan dari penyedia QRIS per transaksi; isi 0 bila tidak ada. Contoh: ${mdrText.replace(/,$/, '')}% dari Rp100.000 = ${formatRupiah(Math.round(persenValue(mdrText) * 1000))}.`}
                    {...form.rupiahProps('mdr')}
                    // Membuka keypad MDR meminta PIN dulu bila menyala (MDR mengubah angka Laporan)
                    onPress={() => pin.guard('untuk mengubah MDR QRIS', form.rupiahProps('mdr').onPress)}
                  />
                </View>
              </Group>
              ) } : null,
              // Edisi skripsi tanpa CMS (Log Q-412): tidak ada pengaturan fitur dari tim Cuanku, semua menu tampil. Kondisi
              // ditulis langsung supaya bagian ini terbuang dari paket edisi skripsi (lihat build/edition.ts)
              process.env.EXPO_PUBLIC_APP_EDITION !== 'skripsi' ? { key: 'fitur', node: (
            <Group title="Pengaturan fitur" note="Diatur tim Cuanku. HP mengambil pengaturan terbaru saat ada internet.">
              {link ? (
                <>
                  <StatusLine
                    icon="update"
                    text={`Pengaturan fitur terakhir diperbarui: ${link.lastCheck ? formatTanggalJam(new Date(link.lastCheck)) : 'belum pernah'}`}
                  />
                  {hidden.length > 0 && <StatusLine icon="information-outline" text={`Dimatikan tim Cuanku untuk toko ini: ${hidden.join(', ')}.`} />}
                  <AppButton
                    label={checking ? 'Memeriksa…' : 'Perbarui pengaturan'}
                    variant="secondary"
                    icon="refresh"
                    disabled={checking || link.status === 'dicabut'}
                    disabledReason={checking ? 'Sedang memeriksa pengaturan terbaru…' : 'HP ini tidak lagi terhubung ke toko, jadi tidak menerima pengaturan baru.'}
                    onPress={syncNow}
                  />
                </>
              ) : (
                <>
                  <StatusLine icon="information-outline" text="HP ini belum diaktifkan, jadi semua menu tampil. Aktifkan dengan kode dari tim Cuanku." />
                  <AppButton label="Aktifkan HP ini" variant="secondary" icon="key-outline" onPress={() => router.navigate('/u03')} />
                </>
              )}
            </Group>
              ) } : null,
              // Laporan kesalahan manual lewat WhatsApp (Log Q-288 e, Q-366); kiriman otomatis ke CMS berjalan sendiri
              { key: 'bantuan', node: (
            <Group title="Bantuan" note="Bila aplikasi bermasalah, kirim catatan kesalahannya ke tim Cuanku. Tanpa data penjualan atau pelanggan.">
              <ErrorReportButton />
              <AppVersionLine />
            </Group>
              ) },
            ].filter((section) => section !== null)}
          />
        </View>
      </KeypadFormScroll>
      {pin.element}

      {/*
       * Sumber gambar QRIS (Log Q-218): foto QRIS toko dari kamera/galeri (dicetak dari aplikasi merchant atau tangkapan layar).
       * QRIS contoh dihapus (pemilik 28/11/2026, Log Q-410)
       */}
      {choosingQris && (
        <PhotoSourceSheet
          kind="qris"
          title={qris ? 'Ganti gambar QRIS' : 'Atur gambar QRIS'}
          onPicked={(uri) => {
            setChoosingQris(false);
            setQris({ kind: 'foto', uri });
            toast.show('Gambar QRIS toko dipasang. Pastikan seluruh kodenya terlihat jelas sebelum dipakai pembeli.', 'success');
          }}
          onClose={() => setChoosingQris(false)}
        />
      )}
      <ConfirmDialog
        visible={confirmRemoveQris}
        danger
        title="Hapus gambar QRIS?"
        confirmLabel="Hapus"
        onCancel={() => setConfirmRemoveQris(false)}
        onConfirm={() => {
          setConfirmRemoveQris(false);
          setQris(null);
          toast.show('Gambar QRIS dihapus. Cara bayar QRIS tidak bisa dipilih sampai diatur lagi.');
        }}
      >
        Cara bayar QRIS tidak bisa dipilih saat transaksi sampai gambar QRIS diatur lagi. Transaksi QRIS lama tetap tersimpan.
      </ConfirmDialog>
    </SafeAreaView>
  );
}

/**
 * Versi aplikasi di Bantuan (dibutuhkan saat melapor masalah) + varian build bila bukan pilot (Log Q-378). Build UAT dan
 * pengembangan: tekan lama baris ini = Pembanding UAT, pintu tersembunyi untuk penguji (pemilik 19/11/2026, Log Q-288 d:
 * "menu tersembunyi Pembanding UAT"); tidak tampak bisa ditekan supaya user tidak membukanya tanpa sengaja. Build pilot:
 * teks biasa.
 */
function AppVersionLine() {
  // Keterangan dalam kurung hanya di build pengembangan, supaya edisi yang sedang dicoba terlihat (Log Q-412). Build UAT dan
  // pilot hanya nomor versi: keterangan "(uji ke user, edisi skripsi)" tidak diperlukan user (pemilik 01/12/2026, Log Q-436)
  const edition = IS_THESIS_EDITION ? ', edisi skripsi' : '';
  const variantName = APP_VARIANT === 'dev' ? ` (pengembangan${edition})` : '';
  const text = `Versi aplikasi ${appVersion() ?? '—'}${variantName}`;
  if (!hasUatTools) return <AppText variant="caption">{text}</AppText>;
  return (
    <Pressable accessibilityLabel={text} onLongPress={() => router.navigate('/uat')} delayLongPress={800}>
      <AppText variant="caption">{text}</AppText>
    </Pressable>
  );
}

/** Kelompok pengaturan = satu kartu berjudul, sama dengan halaman Backup & Restore (pemilik 28/11/2026, Log Q-407). */
const Group = SectionCard;

/** Baris keterangan keadaan (printer, QRIS, sinkron). */
function StatusLine({ icon, text, warning }: { icon: 'printer-outline' | 'alert-outline' | 'update' | 'information-outline'; text: string; warning?: boolean }) {
  const { t } = useAppTheme();
  const textColor = warning ? colors.onWarningContainer : colors.onSurfaceVariant;
  return (
    // Ikon di tengah baris pertama, juga bila teksnya beberapa baris (Log Q-348)
    <View style={[styles.lineTop, { gap: t.space.sm }, warning && [styles.warning, { padding: t.space.sm, borderRadius: t.radius.button }]]}>
      <LineIcon name={icon} size={22} color={textColor} variant="body" />
      <AppText style={[styles.flex, { color: textColor }]}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  lineTop: { flexDirection: 'row', alignItems: 'flex-start' },
  warning: { backgroundColor: colors.warningContainer } });
