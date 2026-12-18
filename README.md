# Cuanku PoS

Kode program aplikasi kasir (*Point of Sales*) Android **Cuanku PoS** versi **1.0.32**, yang dikembangkan untuk skripsi:

> **Rancang Bangun Aplikasi *Point of Sales* Berbasis Android dengan Fitur Loyalitas Pelanggan Menggunakan Metode *Rapid Application Development* pada Toko Kelontong Pak Huri**
> Rhehan Muzaky, Program Studi S1 Bisnis Digital, Universitas Pendidikan Indonesia, Kampus Tasikmalaya, 2026

Desain antarmuka: [Figma "Cuanku PoS – Desain UI"](https://www.figma.com/design/oZdEXEO32fRksTaTonllJ2)

## Teknologi

React Native, Expo SDK 58, TypeScript, SQLite (data tersimpan di ponsel, aplikasi dapat digunakan tanpa internet), dan modul native Kotlin untuk printer thermal Bluetooth.

## Struktur folder

| Folder | Isi |
| --- | --- |
| `app/src/app/` | Rute halaman (Expo Router) |
| `app/src/screens/` | Layar aplikasi |
| `app/src/components/` | Komponen tampilan yang dipakai ulang |
| `app/src/domain/` | Logika bisnis murni beserta pengujian unit (`*.test.ts`) |
| `app/src/db/` | Akses basis data SQLite dan migrasi |
| `app/src/theme/` | Token desain dan pengatur mode Klasik/Modern |
| `app/src/printer/` | Pengelolaan printer thermal |
| `app/src/sync/`, `system/`, `share/`, `photo/` | Google Drive, cadangan malam, berbagi, dan foto produk |
| `app/src/build/` | Pengaturan build aplikasi |
| `app/modules/` | Modul native Kotlin |
| `tools/uji/` | Skrip pengujian alur otomatis |

Folder `app/android/` tidak disertakan karena dihasilkan otomatis oleh Expo (`npx expo prebuild`).

## Menjalankan aplikasi

Membutuhkan Node.js 22.

```bash
cd app
npm install
```

Buat file `app/.env` berisi:

```
EXPO_PUBLIC_APP_EDITION=skripsi
```

Lalu jalankan salah satu:

```bash
npm run web        # pratinjau di peramban
npm run android    # di ponsel atau emulator Android (membutuhkan Android SDK)
npm test           # pengujian unit
```

Printer thermal, Google Drive, dan berbagi langsung ke WhatsApp hanya bekerja di ponsel Android.

## Catatan

- Komentar bertanda "Log Q-…" di dalam kode merujuk ke nomor catatan pengembangan.
- Di `tools/uji/`, nomor seri ponsel ditulis sebagai `NOMOR_SERI_HP`.

## Hak cipta

© 2026 Rhehan Muzaky. Kode ini dibuka untuk keperluan akademik (pemeriksaan skripsi). Penggunaan, penyalinan, atau penyebaran untuk keperluan lain memerlukan izin penulis.
