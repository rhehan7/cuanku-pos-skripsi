import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { AppText } from '@/components/AppText';
import { BottomPanel } from '@/components/CartParts';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { contentStyle } from '@/components/layout';
import { noBreak } from '@/components/noBreak';
import { QrisImage } from '@/components/QrisImage';
import { ShareTargetSheet } from '@/components/ShareTargetSheet';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/Toast';
import { useEqualButtons } from '@/components/useEqualButtons';
import { useFocusData } from '@/components/useFocusData';
import { loadCart, saveCart } from '@/db/keranjang';
import { logAppError } from '@/db/catatan-kesalahan';
import { loadNotaSettings, loadQris } from '@/db/pengaturan';
import { getCustomer } from '@/db/pelanggan';
import { cancelOrder, getOrder } from '@/db/pesanan';
import { abandonOrderCart, orderCartItems, payingOrderId, setEditingOrder, setPayingOrder } from '@/db/pesanan-keranjang';
import { EMPTY_CART } from '@/domain/keranjang';
import { notaStoreName } from '@/domain/nota';
import { orderShareCaption } from '@/domain/pesanan';
import { chatFallbackNote, shareErrorMessage, type ShareTarget } from '@/domain/berbagi';
import { dateTimeShort } from '@/domain/riwayat';
import { formatRupiah } from '@/domain/rupiah';
import { openCustomerChat, sendImageTo } from '@/share/share';
import { useStoreLink } from '@/sync/StoreLink';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, size } from '@/theme/tokens';

/**
 * Nota Pesanan (Log Q-285, Q-294): nota "BELUM DIBAYAR" untuk pesanan lewat WhatsApp.
 * - [Kirim ke WhatsApp]: lembar nota dikirim sebagai GAMBAR lewat menu berbagi HP (pilih WhatsApp lalu chat pelanggan;
 *   pemilik 19/11/2026): tampak resmi seperti nota penjualan, tidak bisa diubah, dan memuat gambar QRIS toko untuk bayar
 *   dari rumah. WhatsApp tidak bisa dibuka langsung ke chat tertentu dengan lampiran gambar, jadi chat dipilih sendiri.
 * - [Bayar Sekarang]: isi pesanan masuk keranjang (harus kosong) → Keranjang → Pembayaran seperti biasa; setelah
 *   transaksi tersimpan pesanan hilang dari daftar.
 * - [Batalkan Pesanan]: dihapus setelah dikonfirmasi (stok tidak berubah, karena belum pernah berkurang).
 * Tata letak tombol (pemilik 19/11/2026, keputusan AI): [Kirim ke WhatsApp] (utama) + [Ubah Pesanan | Bayar Sekarang]
 * menetap di panel bawah, selalu terlihat walau nota panjang; [Batalkan] di header kanan (merah), jauh dari tombol lain
 * supaya tidak tertekan tanpa sengaja, sama dengan [Kosongkan] di Keranjang.
 */
export default function NotaPesananScreen() {
  const { t } = useAppTheme();
  const toast = useToast();
  const { link } = useStoreLink();
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => ({ order: getOrder(id ?? ''), paying: payingOrderId() }), [id]);
  const [data] = useFocusData(load);
  const [askCancel, setAskCancel] = useState(false);
  // Keranjang masih berisi barang lain saat [Ubah Pesanan] / [Bayar Sekarang] (Log Q-322)
  const [busyCart, setBusyCart] = useState<null | 'ubah' | 'bayar'>(null);
  const order = data.order;
  // [Ubah Pesanan] dan [Bayar Sekarang] berdampingan selalu sama tinggi
  const equal = useEqualButtons();
  // Kembali dari Pembayaran tanpa membayar (dibuka dari [Bayar Sekarang]): isi pesanan di keranjang dikembalikan, keranjang
  // kosong lagi, pesanan tetap belum dibayar (sama dengan keluar dari Catat Transaksi saat mengubah pesanan)
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (!id || payingOrderId() !== id) return;
        const number = abandonOrderCart();
        saveCart({ items: [], updatedAt: '' });
        if (number) toast.show(noBreak(`Pesanan ${number} belum dibayar.`), 'info');
      }),
    [navigation, id, toast],
  );
  // Lembar nota yang digambar menjadi gambar untuk dikirim; QRIS toko dibaca sekali
  const paper = useRef<ComponentRef<typeof View>>(null);
  const [qris] = useState(loadQris);
  const [sending, setSending] = useState(false);
  // Chat pelanggan tidak bisa dibuka langsung: gambar nota menunggu dikirim lewat aplikasi pesan pilihan (Log Q-386)
  const [choosingApp, setChoosingApp] = useState<{ uri: string; caption: string; note: string; targets: ShareTarget[] } | null>(null);
  // QRIS hanya ikut di GAMBAR yang dikirim ke pelanggan, tidak di layar (pemilik 19/11/2026: kasir tidak butuh informasi
  // itu di layar, jadi nota lebih ringkas). Selama gambar disiapkan, bagian QRIS digambar sesaat lalu disembunyikan lagi.
  const [withQris, setWithQris] = useState(false);
  // Dipanggil saat gambar QRIS selesai dimuat (gambar dari file HP butuh waktu sebelum bisa ikut digambar)
  const qrisLoaded = useRef<(() => void) | null>(null);

  if (!order) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: t.screenBackground }]} edges={['left', 'right', 'bottom']}>
        <AppHeader title="Nota Pesanan" onBack={() => router.back()} />
        <View style={{ padding: size.screenGutter, gap: t.space.md }}>
          <AppText>Pesanan ini sudah tidak ada: sudah dibayar atau dibatalkan.</AppText>
          <AppButton label="Lihat daftar pesanan" variant="secondary" navigate onPress={() => router.navigate('/pesanan')} />
        </View>
      </SafeAreaView>
    );
  }
  const storeName = notaStoreName(loadNotaSettings().name, link?.storeName);

  // QRIS di nota hanya bila fitur QRIS menyala dan gambar QRIS toko sudah dipasang (Pengaturan Toko)
  const showQris = (!link || link.features.qris) && !!qris;

  /*
   * Lembar nota putih → PNG → langsung ke chat WhatsApp pelanggan (pemilik 21/11/2026, Log Q-359): build native, pelanggan
   * punya No. HP, dan WhatsApp terpasang. Selain itu (tanpa nomor, tanpa WhatsApp, cara langsung gagal) → lembar berisi
   * aplikasi pesan saja + alasannya (pemilik 27/11/2026, Log Q-386); Expo Go → menu berbagi HP seperti [Bagikan] nota (T-10)
   */
  const send = async () => {
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
      toast.show('Kirim nota pesanan hanya bisa di HP.', 'info');
      return;
    }
    setSending(true);
    try {
      if (showQris) {
        // Tunggu gambar QRIS dimuat (paling lama 1,5 detik), lalu dua bingkai layar supaya sudah tergambar
        const loaded = new Promise<void>((resolve) => {
          qrisLoaded.current = resolve;
          setTimeout(resolve, 1500);
        });
        setWithQris(true);
        await loaded;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      const uri = await captureRef(paper, { format: 'png', quality: 1, result: 'tmpfile' });
      const caption = orderShareCaption(order, storeName);
      const result = await openCustomerChat(uri, getCustomer(order.customerId)?.phone, caption, `Kirim nota pesanan ${order.customerName}`);
      if (result.kind === 'pilih') setChoosingApp({ uri, caption, note: chatFallbackNote(result.reason), targets: result.targets });
    } catch (thrown) {
      logAppError('lainnya', thrown, 'kirim nota pesanan');
      toast.show('Nota pesanan belum bisa dikirim. Coba tekan Kirim lagi.', 'error');
    } finally {
      setSending(false);
      setWithQris(false);
    }
  };

  // Ubah pesanan (pelanggan menambah barang lewat chat, pemilik 19/11/2026): isi pesanan masuk keranjang yang kosong, lalu
  // Catat Transaksi untuk menambah barang; [Simpan Perubahan] di Keranjang menimpa pesanan ini (nomor tetap)
  const editOrder = () => {
    if (loadCart().items.length) {
      setBusyCart('ubah');
      return;
    }
    startEdit();
  };
  const startEdit = () => {
    saveCart({ items: orderCartItems(order), extraDiscount: order.extraDiscount, customerId: order.customerId, updatedAt: new Date().toISOString() });
    setEditingOrder(order.id);
    toast.show(noBreak(`Pesanan ${order.number} ada di keranjang. Tambah atau ubah barangnya, lalu tekan Simpan Perubahan di Keranjang.`), 'info');
    router.navigate('/t01');
  };

  const pay = () => {
    // Keranjang hanya satu: pesanan tidak menimpa barang yang sedang dicatat; ditanya dulu (Log Q-322)
    if (loadCart().items.length) {
      setBusyCart('bayar');
      return;
    }
    startPay();
  };
  const startPay = () => {
    saveCart({ items: orderCartItems(order), extraDiscount: order.extraDiscount, customerId: order.customerId, updatedAt: new Date().toISOString() });
    setPayingOrder(order.id);
    // Langsung ke Pembayaran (pemilik 19/11/2026): isinya sudah diperiksa saat pesanan dibuat; mengubah barang lewat
    // [Ubah Pesanan]. Setelah tersimpan, Pembayaran kembali ke Catat Transaksi seperti penjualan biasa
    router.navigate('/t08');
  };

  // Keranjang masih berisi barang lain (pemilik 19/11/2026, Log Q-322): dulu hanya pesan; sekarang dialog dengan pilihan
  // [Kosongkan, lalu ubah/bayar pesanan] atau [Lihat keranjang] untuk memeriksa isinya dulu
  const clearThenContinue = (what: 'ubah' | 'bayar') => {
    setBusyCart(null);
    saveCart(EMPTY_CART);
    // Pesanan lain yang sedang diubah/dibayar di keranjang itu kembali seperti semula (belum dibayar)
    abandonOrderCart();
    toast.show('Keranjang dikosongkan.', 'info');
    if (what === 'ubah') startEdit();
    else startPay();
  };

  const cancel = () => {
    setAskCancel(false);
    cancelOrder(order.id);
    toast.show(noBreak(`Pesanan ${order.number} dibatalkan.`), 'info');
    router.back();
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.listBackground }]} edges={['left', 'right']}>
      <AppHeader
        title="Nota Pesanan"
        onBack={() => router.back()}
        action={{ icon: 'close-circle-outline', label: 'Batalkan', accessibilityLabel: 'Batalkan pesanan', danger: true, ambiguous: true, onPress: () => setAskCancel(true) }}
      />
      <ScrollView style={styles.flex} contentContainerStyle={[contentStyle, { padding: size.screenGutter, gap: t.space.md, paddingBottom: t.space.lg }]}>
        {/* Kertas nota: putih bergaris tepi, isi seperti nota penjualan + tanda BELUM DIBAYAR */}
        <View
          ref={paper}
          // Android: tampilan yang digambar menjadi gambar tidak boleh diringkas oleh sistem
          collapsable={false}
          style={[styles.paper, { borderRadius: t.radius.card, padding: t.space.md, gap: t.space.xs }]}
          accessibilityLabel={`Nota pesanan ${order.number}`}
        >
          <AppText variant="section" style={styles.center}>
            {storeName}
          </AppText>
          <View style={[styles.center, { marginVertical: t.space.xs }]}>
            <StatusBadge kind="orderOpen" />
          </View>
          <AppText num color="onSurfaceVariant">{noBreak(`${order.number} · ${dateTimeShort(new Date(order.createdAt))}`)}</AppText>
          <AppText>{`Pelanggan: ${order.customerName}`}</AppText>
          <View style={[styles.rule, { marginVertical: t.space.xs }]} />
          {order.lines.map((line, i) => (
            <View key={`${line.name}-${i}`} style={[styles.row, { gap: t.space.sm }]}>
              <AppText style={styles.flex}>{`${line.name} · ${line.qtyText}`}</AppText>
              <AppText num>{noBreak(formatRupiah(line.amount))}</AppText>
            </View>
          ))}
          <View style={[styles.rule, { marginVertical: t.space.xs }]} />
          <View style={[styles.row, { gap: t.space.sm }]}>
            <AppText variant="section" style={styles.flex}>
              Total
            </AppText>
            <AppText variant="section" num>
              {noBreak(formatRupiah(order.total))}
            </AppText>
          </View>
          {/* Harga di etalase WhatsApp diatur terpisah: nota ini yang menjadi patokan (Log Q-285) */}
          {/* "Silahkan" sesuai permintaan pemilik (19/11/2026) */}
          <AppText variant="caption">Harga mengikuti nota ini. Silahkan dibayar tunai saat mengambil barang.</AppText>
          {withQris && qris && (
            // Bayar dari rumah: pindai QRIS toko, ketik nominal Total (QRIS statis tidak membawa nominal)
            <View style={[styles.center, { alignItems: 'center', gap: t.space.xs, marginTop: t.space.sm }]}>
              <AppText variant="bodyStrong" style={styles.center}>
                Atau bisa juga bayar langsung lewat QRIS berikut:
              </AppText>
              <QrisImage qris={qris} size={160} onLoad={() => qrisLoaded.current?.()} />
              {/* QRIS statis: nominal diketik pelanggan; bukti bayar dikirim supaya kasir bisa mencocokkan (Log Q-285) */}
              <AppText variant="caption" num style={styles.center}>
                {noBreak(`Ketik nominal ${formatRupiah(order.total)}, lalu kirim bukti bayarnya ke chat ini.`)}
              </AppText>
            </View>
          )}
        </View>

        {showQris && <AppText variant="caption">Gambar QRIS toko ikut di bawah nota saat dikirim ke WhatsApp.</AppText>}
      </ScrollView>

      {/* Panel bawah tetap: kirim (utama) + ubah / bayar berdampingan */}
      <BottomPanel>
        <AppButton label={sending ? 'Menyiapkan gambar…' : 'Kirim ke WhatsApp'} icon="whatsapp" onPress={send} disabled={sending} />
        <View style={[styles.row, { gap: t.space.sm }]}>
          {/* Dengan ikon (pemilik 19/11/2026, Log Q-317): lebar mengikuti panjang label, sisa dibagi, isian kiri-kanan 8 dp,
              supaya label + ikon tetap satu baris di HP 360 */}
          <View style={styles.fit}>
            <AppButton label="Ubah Pesanan" icon="pencil-outline" variant="secondary" paddingX={t.space.sm} onPress={editOrder} minHeight={equal.minHeight} onLabelLayout={equal.track('ubah')} />
          </View>
          <View style={styles.fit}>
            <AppButton label="Bayar Sekarang" icon="cash" variant="secondary" paddingX={t.space.sm} onPress={pay} minHeight={equal.minHeight} onLabelLayout={equal.track('bayar')} />
          </View>
        </View>
      </BottomPanel>

      {busyCart && (
        <ConfirmDialog
          visible
          stacked
          danger
          title="Keranjang masih berisi barang lain"
          confirmLabel={busyCart === 'ubah' ? 'Kosongkan, lalu ubah pesanan' : 'Kosongkan, lalu bayar pesanan'}
          extraAction={{
            label: 'Lihat keranjang',
            onPress: () => {
              setBusyCart(null);
              router.navigate('/t05');
            },
          }}
          onCancel={() => setBusyCart(null)}
          onConfirm={() => clearThenContinue(busyCart)}
        >
          <AppText>{noBreak(`Keranjang berisi ${loadCart().items.length} barang yang belum dibayar. Pesanan ini baru bisa ${busyCart === 'ubah' ? 'diubah' : 'dibayar'} setelah keranjang kosong. Stok barang di keranjang tidak berubah.`)}</AppText>
        </ConfirmDialog>
      )}
      {choosingApp && (
        <ShareTargetSheet
          title="Kirim nota lewat"
          note={choosingApp.note}
          targets={choosingApp.targets}
          busy={false}
          onChoose={(target) => {
            const { uri, caption } = choosingApp;
            setChoosingApp(null);
            void sendImageTo(target, uri, caption).then((sent) => {
              const message = sent.ok ? null : shareErrorMessage(sent.code, target.label);
              if (message) toast.show(message, 'error');
            });
          }}
          onClose={() => setChoosingApp(null)}
        />
      )}
      {askCancel && (
        <ConfirmDialog visible danger title="Batalkan pesanan?" confirmLabel="Batalkan Pesanan" cancelLabel="Kembali" onCancel={() => setAskCancel(false)} onConfirm={cancel}>
          <AppText num>{noBreak(`Pesanan ${order.number} atas nama ${order.customerName} (${formatRupiah(order.total)}) dihapus. Stok tidak berubah.`)}</AppText>
        </ConfirmDialog>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Lebar mengikuti isi, sisa dibagi, boleh menyusut (RN: flexShrink bawaan 0 membuat isi meluber)
  fit: { flexGrow: 1, flexShrink: 1 },
  flex: { flex: 1, minWidth: 0 },
  paper: { backgroundColor: colors.surfaceContainerLowest, borderWidth: size.line, borderColor: colors.outlineVariant },
  center: { alignSelf: 'center', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  rule: { borderTopWidth: size.line, borderStyle: 'dashed', borderColor: colors.outlineVariant },
});
