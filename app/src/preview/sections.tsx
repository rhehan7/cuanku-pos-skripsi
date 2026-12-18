/**
 * Bagian "Pratinjau (bukan bagian aplikasi)" di halaman aplikasi (Log Q-340, Q-378): dipindah dari tiap halaman ke sini
 * supaya tidak ikut paket build UAT/pilot. Halaman aplikasi memanggilnya lewat `preview?.XxxPreview` (lihat
 * `build/preview.ts`), dengan keadaan halaman yang perlu diubah dikirim sebagai callback.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import { AppText } from '@/components/AppText';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ModeSwitch } from '@/components/ModeSwitch';
import { noBreak } from '@/components/noBreak';
import { PickerField } from '@/components/PickerField';
import { PreviewSection } from '@/components/PreviewSection';
import { useToast } from '@/components/Toast';
import { useSafeSave } from '@/components/useSafeSave';
import { cancelPastYears, seedPastYears } from './contoh-laporan';
import { seedExampleCustomers, seedExampleSales } from './contoh-transaksi';
import { addCategory } from '@/db/kategori';
import { adjustStock } from '@/db/stok';
import { deleteAllProducts } from './hapus-produk';
import { getProduct } from '@/db/produk';
import { seedExampleProducts } from './contoh-produk';
import type { CartDraft } from '@/domain/keranjang';
import { roundingExampleCost } from '@/domain/pembulatan-modal';
import type { Product } from '@/domain/produk';
import { formatRupiah } from '@/domain/rupiah';
import { cmsBaseUrl } from '@/sync/cms';
import { deviceModel } from '@/sync/perangkat';
import { useStoreLink } from '@/sync/StoreLink';
import { size } from '@/theme/tokens';
import { CONTOH_KATEGORI, DASHBOARD_EXAMPLES, exampleCart, PRODUCT_EXAMPLES, type DashboardExample, type ProductExample } from './examples';

const TITLE = 'Pratinjau (bukan bagian aplikasi)';

/** U-03 Aktivasi: server CMS, nama HP, status, [Lupakan aktivasi]. */
const STATUS_LABEL = { aktif: 'aktif', nonaktif: 'toko nonaktif', dicabut: 'HP dicabut' } as const;
export function AktivasiPreview({ onForgotten }: { onForgotten: () => void }) {
  const toast = useToast();
  const { link, forget } = useStoreLink();
  return (
    <PreviewSection
      title={TITLE}
      note="Halaman ini tersambung ke server CMS sungguhan di laptop. Cara melihat keadaan lain: kode asal → kode salah; kuota toko di CMS dikurangi → kuota penuh; toko dinonaktifkan di CMS → toko nonaktif; WiFi HP dimatikan → tanpa internet."
    >
      <ModeSwitch />
      <AppText variant="caption">Server: {cmsBaseUrl()}</AppText>
      <AppText variant="caption">Nama HP di CMS: {deviceModel()}</AppText>
      <AppText variant="caption">
        HP ini: {link ? `${link.storeName} (${STATUS_LABEL[link.status]}, versi pengaturan ${link.version})` : 'belum diaktifkan'}
      </AppText>
      {link && (
        <AppButton
          label="Lupakan aktivasi di HP ini"
          variant="dangerOutline"
          icon="link-variant-off"
          onPress={async () => {
            await forget();
            onForgotten();
            toast.show('Aktivasi di HP ini dihapus. HP tetap tercatat di CMS sampai dicabut admin.', 'info');
          }}
        />
      )}
    </PreviewSection>
  );
}

/** U-01 Dashboard: keadaan contoh (fitur dimatikan, toko baru buka) + contoh peringatan memori HP. */
export function DashboardPreview({
  example,
  onExampleChange,
  exampleStorage,
  onExampleStorageChange,
}: {
  example: DashboardExample | 'cms';
  onExampleChange: (example: DashboardExample | 'cms') => void;
  exampleStorage: number | null;
  onExampleStorageChange: (bytes: number | null) => void;
}) {
  const { link } = useStoreLink();
  return (
    <PreviewSection title={TITLE} note="Pilih mode tampilan dan keadaan contoh untuk melihat isi Dashboard.">
      <ModeSwitch />
      <PickerField<DashboardExample | 'cms'>
        label="Keadaan contoh"
        placeholder="Pilih keadaan"
        sheetTitle="Keadaan contoh"
        options={[
          ...(link
            ? [{ value: 'cms' as const, label: 'Fitur dari CMS (HP ini)', description: `Pengaturan fitur ${link.storeName} versi ${link.version}. Angka ringkasan tetap contoh.` }]
            : []),
          ...(Object.keys(DASHBOARD_EXAMPLES) as DashboardExample[]).map((k) => ({ value: k, label: DASHBOARD_EXAMPLES[k].label, description: DASHBOARD_EXAMPLES[k].description })),
        ]}
        value={example === 'cms' && !link ? 'normal' : example}
        onChange={onExampleChange}
      />
      <AppText variant="caption">
        {link ? `HP ini terhubung ke ${link.storeName} di CMS.` : 'HP ini belum diaktifkan: menu memakai keadaan contoh. Aktifkan lewat U-03 untuk memakai pengaturan fitur dari CMS.'}
      </AppText>
      <AppButton label="Buka Aktivasi Toko (U-03)" variant="text" navigate icon="key-outline" onPress={() => router.navigate('/u03')} />
      {/* Contoh peringatan memori (Log Q-101 f): di browser sisa memori tidak terbaca, di HP tampil sendiri bila < 300 MB */}
      <AppButton
        label={exampleStorage === null ? 'Contoh: memori HP hampir penuh' : exampleStorage > 100 * 1024 * 1024 ? 'Contoh: memori HP sangat penuh' : 'Kembalikan memori asli'}
        variant="secondary"
        onPress={() => onExampleStorageChange(exampleStorage === null ? 180 * 1024 * 1024 : exampleStorage > 100 * 1024 * 1024 ? 60 * 1024 * 1024 : null)}
      />
    </PreviewSection>
  );
}

/** T-13 Detail Transaksi: pindah ke pembanding UAT (versi spesifikasi) dan versi dialog Batalkan (Log Q-158, Q-173). */
export function DetailTransaksiPreview({ txId, isSpecVersion, isFreeTextCancel }: { txId: string; isSpecVersion: boolean; isFreeTextCancel: boolean }) {
  return (
    <PreviewSection title={TITLE}>
      <ModeSwitch />
      <AppButton
        label={isSpecVersion ? 'Buka versi utama (usulan)' : 'Buka pembanding UAT (versi spesifikasi)'}
        variant="text"
        navigate
        onPress={() => router.replace({ pathname: '/t13', params: { id: txId, ...(isSpecVersion ? {} : { versi: 'spesifikasi' }) } })}
      />
      {/* T-15 dua versi alasan (Log Q-173): pilihan cepat (bawaan) atau teks bebas (spesifikasi) */}
      <AppButton
        label={isFreeTextCancel ? 'Dialog Batalkan: versi utama (pilihan alasan)' : 'Dialog Batalkan: pembanding UAT (alasan teks bebas)'}
        variant="text"
        navigate
        onPress={() => router.replace({ pathname: '/t13', params: { id: txId, ...(isSpecVersion ? { versi: 'spesifikasi' } : {}), ...(isFreeTextCancel ? {} : { batal: 'teks' }) } })}
      />
    </PreviewSection>
  );
}

/** T-17 Detail hutang pelanggan: pindah ke pembanding UAT (versi spesifikasi, Log Q-161). */
export function HutangDetailPreview({ customerId, isSpecVersion }: { customerId: string; isSpecVersion: boolean }) {
  return (
    <PreviewSection title={TITLE}>
      <ModeSwitch />
      <AppButton
        label={isSpecVersion ? 'Buka versi utama (usulan)' : 'Buka pembanding UAT (versi spesifikasi)'}
        variant="text"
        navigate
        onPress={() => router.replace({ pathname: '/t17', params: { pelanggan: customerId, ...(isSpecVersion ? {} : { versi: 'spesifikasi' }) } })}
      />
    </PreviewSection>
  );
}

/** [Isi transaksi contoh] lewat jalur simpan yang sama (stok ikut berkurang); dipakai Hutang dan Riwayat. */
function SeedSalesButton({ doneText, onSeeded }: { doneText: (count: number) => string; onSeeded: () => void }) {
  const toast = useToast();
  const safeSave = useSafeSave();
  return (
    <AppButton
      label="Isi transaksi contoh"
      variant="secondary"
      icon="database-plus-outline"
      onPress={() => {
        const count = safeSave(() => seedExampleSales(), 'transaksi contoh');
        if (count === undefined) return;
        onSeeded();
        toast.show(count ? doneText(count) : 'Isi produk contoh dulu di Kelola Produk & Stok.', count ? 'success' : 'info');
      }}
    />
  );
}

/** T-16 Hutang Pelanggan: transaksi contoh (termasuk 2 hutang). */
export function HutangPreview({ onSeeded }: { onSeeded: () => void }) {
  return (
    <PreviewSection title={TITLE} note="Transaksi contoh (termasuk 2 hutang) dibuat lewat jalur simpan yang sama.">
      <ModeSwitch />
      <SeedSalesButton doneText={(count) => `${count} transaksi contoh ditambahkan.`} onSeeded={onSeeded} />
    </PreviewSection>
  );
}

/** T-12 Riwayat Transaksi: transaksi contoh + pindah ke pembanding UAT (versi usulan, Log Q-155). */
export function RiwayatPreview({ isSpecVersion, onSeeded }: { isSpecVersion: boolean; onSeeded: () => void }) {
  return (
    <PreviewSection title={TITLE} note="Transaksi contoh dibuat lewat jalur simpan yang sama (stok ikut berkurang).">
      <ModeSwitch />
      <SeedSalesButton doneText={(count) => `${count} transaksi contoh ditambahkan (hari ini sampai 10 hari lalu).`} onSeeded={onSeeded} />
      <AppButton
        label={isSpecVersion ? 'Buka pembanding UAT (versi usulan)' : 'Buka versi utama (spesifikasi)'}
        variant="text"
        navigate
        onPress={() => router.replace({ pathname: '/t12', params: isSpecVersion ? { versi: 'usulan' } : {} })}
      />
    </PreviewSection>
  );
}

/** P-05 Kategori: kategori contoh (kolom cari muncul bila lebih dari 8). */
export function KategoriPreview({ onAdded }: { onAdded: () => void }) {
  const toast = useToast();
  return (
    <PreviewSection title={TITLE} note="Kolom cari muncul bila kategori lebih dari 8. Isi kategori contoh untuk mencobanya.">
      <ModeSwitch />
      <AppButton
        label={`Isi ${CONTOH_KATEGORI.length} kategori contoh ke HP ini`}
        variant="secondary"
        icon="database-plus-outline"
        onPress={() => {
          const added = CONTOH_KATEGORI.filter((name) => addCategory(name, 'kelola').ok).length;
          onAdded();
          toast.show(added ? `${added} kategori contoh disimpan di HP ini.` : 'Semua kategori contoh sudah ada di HP ini.', added ? 'success' : 'info');
        }}
      />
    </PreviewSection>
  );
}

/** Kelola Pelanggan: pelanggan contoh (kolom cari muncul bila lebih dari 8). */
export function KelolaPelangganPreview({ onAdded }: { onAdded: () => void }) {
  const toast = useToast();
  return (
    <PreviewSection title={TITLE} note="Kolom cari muncul bila pelanggan lebih dari 8. Isi pelanggan contoh untuk mencobanya.">
      <ModeSwitch />
      <AppButton
        label="Isi pelanggan contoh"
        variant="secondary"
        icon="database-plus-outline"
        onPress={() => {
          const added = seedExampleCustomers();
          onAdded();
          toast.show(added ? `${added} pelanggan contoh ditambahkan.` : 'Pelanggan contoh sudah ada.', added ? 'success' : 'info');
        }}
      />
    </PreviewSection>
  );
}

/** T-05 Keranjang: pelanggan contoh + keranjang contoh. */
export function KeranjangPreview({ onCartChange }: { onCartChange: (cart: CartDraft) => void }) {
  const toast = useToast();
  return (
    <PreviewSection
      title={TITLE}
      note="Contoh keranjang: 3 produk pertama yang berstok (cara hitung lain, harga sendiri lebih murah, biasa). Mode pembulatan Per total diatur di Pengaturan Toko."
    >
      <ModeSwitch />
      <AppButton
        label="Isi pelanggan contoh"
        variant="secondary"
        onPress={() => {
          const added = seedExampleCustomers();
          toast.show(added ? `${added} pelanggan contoh ditambahkan.` : 'Pelanggan contoh sudah ada.', 'info');
        }}
      />
      <AppButton
        label="Isi contoh keranjang"
        variant="secondary"
        onPress={() => {
          const cart = exampleCart();
          // "Jangan pernah diam": tanpa produk berstok tidak ada yang bisa dimasukkan, jadi dijelaskan
          if (!cart.items.length) toast.show(noBreak('Belum ada produk yang berstok. Isi produk contoh dulu lewat Kelola Produk & Stok.'), 'info');
          else onCartChange(cart);
        }}
      />
    </PreviewSection>
  );
}

/** T-01 Catat Transaksi: draf kemarin (dialog Lanjutkan / Kosongkan) dan kosongkan keranjang. */
export function TransaksiPreview({ onYesterdayDraft, onEmptyCart }: { onYesterdayDraft: () => void; onEmptyCart: () => void }) {
  return (
    <PreviewSection
      title={TITLE}
      note="Produk diambil dari data di HP ini (isi 13 produk contoh lewat Kelola Produk & Stok bila kosong). Indomie Goreng di produk contoh stoknya habis."
    >
      <ModeSwitch />
      <AppButton label="Jadikan draf kemarin" variant="secondary" onPress={onYesterdayDraft} />
      <AppButton label="Kosongkan keranjang" variant="secondary" onPress={onEmptyCart} />
    </PreviewSection>
  );
}

/** L-01 Laporan: data contoh 2 tahun lalu (periode panjang, daftar tahun) dan pembatalannya. */
export function LaporanPreview({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const safeSave = useSafeSave();
  const [isConfirmingUndo, setConfirmingUndo] = useState(false);
  const thisYear = new Date().getFullYear();
  return (
    // PreviewSection sudah memberi jarak tepi sendiri, jadi jarak tepi halaman dibatalkan di sini
    <View style={{ marginHorizontal: -size.screenGutter }}>
      <PreviewSection title={TITLE} note="Untuk mencoba periode panjang dan daftar tahun di Pilih periode.">
        <AppButton
          label="Isi data contoh 2 tahun lalu"
          variant="secondary"
          icon="database-plus-outline"
          onPress={() => {
            const result = safeSave(() => seedPastYears(), 'data contoh');
            if (result === undefined) return;
            onChanged();
            toast.show(
              result.sales
                ? `${result.sales} transaksi dan ${result.entries} catatan kas contoh ditambahkan (tahun ${thisYear - 2}–${thisYear - 1}).`
                : 'Isi produk contoh dulu di Kelola Produk & Stok.',
              result.sales ? 'success' : 'info',
            );
          }}
        />
        <AppButton label="Batalkan data sebelum tahun ini" variant="secondary" icon="database-remove-outline" onPress={() => setConfirmingUndo(true)} />
      </PreviewSection>
      {isConfirmingUndo && (
        <ConfirmDialog
          visible
          danger
          title="Batalkan data contoh?"
          confirmLabel="Batalkan data"
          cancelLabel="Tidak jadi"
          onCancel={() => setConfirmingUndo(false)}
          onConfirm={() => {
            setConfirmingUndo(false);
            const result = safeSave(() => cancelPastYears(), 'pembatalan data contoh');
            if (result === undefined) return;
            onChanged();
            toast.show(`${result.sales} transaksi dan ${result.entries} catatan kas dibatalkan. Stok dan uang sudah kembali.`, 'success');
          }}
        >
          <AppText>
            Semua transaksi dan catatan kas bertanggal sebelum 1 Januari {thisYear} dibatalkan: stok dan Nilai Persediaan kembali, angkanya keluar dari Laporan.
          </AppText>
          <AppText color="onSurfaceVariant">Data tetap tersimpan sebagai Dibatalkan, jadi daftar tahun di Pilih periode tetap ada.</AppText>
        </ConfirmDialog>
      )}
    </View>
  );
}

/**
 * P-01 Kelola Produk & Stok: keadaan contoh, produk contoh ke HP ini, contoh Harga Modal dibulatkan, hapus semua produk.
 * `onCleared` = semua produk HP ini dihapus (halaman mengosongkan centang).
 */
export function ProdukPreview({
  example,
  onExampleChange,
  dbProducts,
  onProductsChanged,
  onCleared,
}: {
  example: ProductExample;
  onExampleChange: (example: ProductExample) => void;
  dbProducts: readonly Product[];
  onProductsChanged: () => void;
  onCleared: () => void;
}) {
  const toast = useToast();
  const [isConfirmingClear, setConfirmingClear] = useState(false);
  const { products: CONTOH } = PRODUCT_EXAMPLES;
  return (
    <PreviewSection
      title={TITLE}
      note="Pilih mode tampilan dan keadaan contoh. Pencarian tanpa hasil: ketik nama yang tidak ada, misalnya “sabun mandi”. Di 13 produk contoh, Telur Ayam sudah ada di Rencana Belanja."
    >
      <ModeSwitch />
      <PickerField<ProductExample>
        label="Keadaan contoh"
        placeholder="Pilih keadaan"
        sheetTitle="Keadaan contoh"
        options={[
          { value: 'hp', label: `Data di HP ini (${dbProducts.length} produk)`, description: 'Produk yang tersimpan di database HP ini lewat Tambah Produk. Tetap ada setelah aplikasi ditutup.' },
          { value: 'berisi', label: `Contoh: ${CONTOH.length} produk`, description: 'Ada produk Tersedia, Menipis, dan Habis; stok berat dengan ¼ ½ ¾ kg dan gram.' },
          { value: 'aman', label: 'Semua stok aman', description: 'Tidak ada produk di tab Stok Menipis.' },
          { value: 'kosong', label: 'Belum ada produk', description: 'Toko baru: tombol Tambah Produk di tengah layar.' },
          { value: 'rencanaMati', label: 'Rencana Belanja dimatikan (CMS)', description: 'Tab Stok Menipis jadi daftar peringatan, tanpa centang dan tombol.' },
          {
            value: 'belanja',
            label: 'Alur belanja (coba Hapus Produk)',
            description: 'Hapus produk ini: Sabun = Sedang Belanja, Kopi Kapal Api = Riwayat Belanja, Minyak Goreng = keduanya, Beras = semua alasan, Indomie = bisa dihapus.',
          },
        ]}
        value={example}
        onChange={onExampleChange}
      />
      {example === 'hp' && (
        <>
          <AppButton
            label={`Isi ${CONTOH.length} produk contoh ke HP ini`}
            variant="secondary"
            icon="database-plus-outline"
            onPress={() => {
              const added = seedExampleProducts(CONTOH.map(({ id: _id, ...p }) => p));
              onProductsChanged();
              toast.show(added ? `${added} produk contoh disimpan di HP ini.` : 'Semua produk contoh sudah ada di HP ini.', added ? 'success' : 'info');
            }}
          />
          {/* Contoh Harga Modal tidak bulat (pemilik 20/11/2026, Log Q-336): keterangan pembulatan (Q-334/Q-335) baru tampil
              bila Harga Modal pecahan, dan produk contoh semuanya bulat. Lewat Barang Masuk sungguhan (seperti user) 50 pcs
              ke Kopi ABC Susu (mis. 25 pcs Rp42.500 + Rp95.000 = 75 pcs Rp137.500 → Rp1.833,33/pcs). Tidak bergantung nama
              persis: bila Kopi ABC Susu tidak ada (mis. ejaannya berbeda di data HP), produk pcs pertama yang dipakai, dan
              Total Biaya dinaikkan Rp1 bila hasilnya kebetulan bulat (temuan pemilik 20/11/2026) */}
          {dbProducts.length > 0 && (
            <AppButton
              label="Contoh Harga Modal dibulatkan"
              variant="secondary"
              onPress={() => {
                const pcsProducts = dbProducts.filter((p) => p.unit === 'pcs');
                const chosen = pcsProducts.find((p) => p.name.trim().toLowerCase() === 'kopi abc susu') ?? pcsProducts[0];
                const stored = chosen ? getProduct(chosen.id) : null;
                if (!stored) {
                  toast.show(`Belum ada produk satuan pcs. Isi ${CONTOH.length} produk contoh dulu.`, 'info');
                  return;
                }
                // Harga per pcs mendekati harga beli biasanya: Harga Beli Terakhir, atau 85% Harga Jual (sama dengan produk contoh)
                const unitPrice = stored.lastPurchasePrice && stored.lastPurchasePrice > 1 ? stored.lastPurchasePrice + 200 : Math.round(stored.price * 0.85);
                const totalCost = roundingExampleCost(stored, 50, unitPrice);
                const result = adjustStock(stored.id, { direction: 'tambah', qty: 50, reason: 'BARANG_MASUK', totalCost, note: 'Contoh pembulatan Harga Modal (pratinjau)' });
                if (!result.ok) {
                  toast.show('Contoh tidak bisa dibuat. Coba lagi.', 'error');
                  return;
                }
                onProductsChanged();
                toast.show(`${stored.name}: Barang Masuk 50 pcs ${formatRupiah(totalCost)}. Lihat keterangan pembulatan di Edit Produk, Sesuaikan Stok, dan Laporan → Stok Barang → Lihat rincian.`, 'success');
              }}
            />
          )}
          {dbProducts.length > 0 && (
            <AppButton label="Hapus semua produk di HP ini" variant="dangerOutline" icon="trash-can-outline" onPress={() => setConfirmingClear(true)} />
          )}
        </>
      )}
      {/* Hapus semua produk di database HP ini (untuk mencoba Tambah Produk dari awal) */}
      <ConfirmDialog
        visible={isConfirmingClear}
        danger
        title="Hapus semua produk di HP ini?"
        confirmLabel="Hapus semua"
        onCancel={() => setConfirmingClear(false)}
        onConfirm={() => {
          setConfirmingClear(false);
          deleteAllProducts();
          onProductsChanged();
          onCleared();
          toast.show('Semua produk di HP ini dihapus. Kategori tetap ada.', 'info');
        }}
      >
        <AppText>Khusus pratinjau: semua produk yang tersimpan di HP ini dihapus. Kategori tetap ada.</AppText>
      </ConfirmDialog>
    </PreviewSection>
  );
}
