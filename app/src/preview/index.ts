/**
 * Isi alat pratinjau (Log Q-340, Q-378), hanya dimuat lewat `build/preview.ts` di varian pengembangan. Semua yang hanya
 * dipakai pratinjau ada di folder ini: halaman pratinjau, bagian "Pratinjau (bukan bagian aplikasi)" tiap halaman
 * aplikasi, dan data contoh. Jangan mengimpor file di folder ini langsung dari kode aplikasi (selalu lewat `preview`),
 * supaya tidak ikut paket build UAT/pilot.
 */
export { default as PratinjauScreen } from './screens/PratinjauScreen';
export { default as FondasiVisualScreen } from './screens/FondasiVisualScreen';
export { default as KeypadJumlahScreen } from './screens/KeypadJumlahScreen';
export { default as UnitSegmentScreen } from './screens/UnitSegmentScreen';
export { default as KeypadRupiahScreen } from './screens/KeypadRupiahScreen';
export { default as DialogSheetScreen } from './screens/DialogSheetScreen';
export { default as PemberitahuanScreen } from './screens/PemberitahuanScreen';
export { default as UjiPrinterScreen } from './screens/UjiPrinterScreen';
export {
  AktivasiPreview,
  DashboardPreview,
  DetailTransaksiPreview,
  HutangDetailPreview,
  HutangPreview,
  KategoriPreview,
  KelolaPelangganPreview,
  KeranjangPreview,
  LaporanPreview,
  ProdukPreview,
  RiwayatPreview,
  TransaksiPreview,
} from './sections';
export { DASHBOARD_EXAMPLES, examplePurchases, PRODUCT_EXAMPLES, yesterdayDraft } from './examples';
export type { DashboardExample, ProductExample } from './examples';
