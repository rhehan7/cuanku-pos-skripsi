/**
 * Config plugin: build rilis APK UAT / pilot (pemilik 28/11/2026, Log Q-396). Ditaruh di config plugin karena folder
 * `android/` dibuat ulang oleh `npx expo prebuild` (tidak di-commit). Empat hal:
 *
 * 1. **Tanda tangan rilis.** APK rilis ditandatangani kunci rilis milik pemilik, bukan kunci debug. Kunci yang sama harus
 *    dipakai untuk setiap versi berikutnya: Android hanya mau memasang pembaruan yang kuncinya sama (kunci beda = aplikasi
 *    lama harus dihapus dulu, data di HP ikut terhapus). Letak file kunci dan kata sandinya dibaca dari
 *    `~/.gradle/gradle.properties` di laptop (di luar proyek, tidak pernah di-commit):
 *    CUANKU_RELEASE_STORE_FILE, CUANKU_RELEASE_STORE_PASSWORD, CUANKU_RELEASE_KEY_ALIAS, CUANKU_RELEASE_KEY_PASSWORD.
 *    Build rilis tanpa kunci itu dihentikan dengan pesan, supaya tidak ada APK rilis bertanda tangan debug yang tersebar.
 *
 * 2. **APK dipisah per jenis prosesor (ABI).** Pustaka native (React Native, Hermes, SQLite, ML Kit) berisi kode mesin
 *    terpisah untuk tiap jenis prosesor HP. Satu APK berisi semuanya = ukurannya berlipat. Saat build rilis dibuat satu APK
 *    per jenis: `arm64-v8a` (hampir semua HP Android 64-bit sejak ±2017, termasuk Redmi 9T) dan `armeabi-v7a` (HP 32-bit
 *    lama / murah). x86 hanya untuk emulator, tidak dibuat. Build debug tidak dipisah (alur pengembangan tetap sama).
 *
 * 3. **Varian UAT terpisah dari aplikasi lain di HP yang sama.** Bila `EXPO_PUBLIC_APP_VARIANT=uat` saat build, ID aplikasi
 *    diberi akhiran `.uat` dan namanya "Cuanku PoS UAT": bisa dipasang berdampingan dengan development build / versi pilot,
 *    datanya terpisah, dan mudah dibedakan di layar HP.
 *
 * 4. **Aturan R8 (pemerkecil kode build rilis) untuk WorkManager** (tugas latar backup malam, Log Q-420, Q-432). R8 membuang
 *    konstruktor yang hanya dipanggil lewat refleksi; WorkManager membuat database & pekerjanya lewat refleksi, sehingga APK
 *    UAT 1.0.2 pertama crash saat dibuka (`NoSuchMethodException: WorkDatabase_Impl.<init>`). Development build tidak
 *    diperkecil, jadi masalah ini hanya muncul di build rilis.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

// Penanda supaya isi tambahan tidak disisipkan dua kali saat prebuild dijalankan ulang tanpa --clean
const MARK = '// cuanku-release-build';

const SIGNING = `
        release { ${MARK}
            // Kunci rilis dari ~/.gradle/gradle.properties (Log Q-396); kosong = build rilis dihentikan di bawah
            if (findProperty('CUANKU_RELEASE_STORE_FILE')) {
                storeFile file(findProperty('CUANKU_RELEASE_STORE_FILE'))
                storePassword findProperty('CUANKU_RELEASE_STORE_PASSWORD')
                keyAlias findProperty('CUANKU_RELEASE_KEY_ALIAS')
                keyPassword findProperty('CUANKU_RELEASE_KEY_PASSWORD')
            }
        }`;

const SPLITS = `
    // APK dipisah per jenis prosesor, hanya saat build rilis (Log Q-396) ${MARK}
    def isReleaseTask = gradle.startParameter.taskNames.any { it.toLowerCase().contains('release') }
    splits {
        abi {
            enable isReleaseTask
            reset()
            include 'arm64-v8a', 'armeabi-v7a'
            universalApk false
        }
    }
    if (isReleaseTask) {
        def pass = findProperty('CUANKU_RELEASE_STORE_PASSWORD')
        if (!findProperty('CUANKU_RELEASE_STORE_FILE') || !pass || pass == 'GANTI_DENGAN_KATA_SANDI') {
            throw new GradleException('Kunci rilis belum diatur: isi CUANKU_RELEASE_* di ~/.gradle/gradle.properties (Log Q-396).')
        }
    }
`;

const VARIANT = `
        // Varian UAT: ID dan nama aplikasi terpisah (Log Q-396) ${MARK}
        def appVariant = System.getenv('EXPO_PUBLIC_APP_VARIANT') ?: 'dev'
        if (appVariant == 'uat') {
            applicationIdSuffix '.uat'
            manifestPlaceholders = [appLabel: 'Cuanku PoS UAT']
        } else {
            manifestPlaceholders = [appLabel: '@string/app_name']
        }`;

function withReleaseGradle(config) {
  return withAppBuildGradle(config, (c) => {
    let gradle = c.modResults.contents;
    if (gradle.includes(MARK)) return c;
    // Tanda tangan rilis di samping kunci debug, lalu tipe build release memakainya
    gradle = gradle.replace(/signingConfigs \{\n/, (m) => `${m}${SIGNING.slice(1)}\n`);
    gradle = gradle.replace(/(release \{\n(?:[^\n]*\n)*?\s*)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
    gradle = gradle.replace(/(defaultConfig \{\n)/, `$1${VARIANT.slice(1)}\n`);
    gradle = gradle.replace(/(\n    packagingOptions \{)/, `\n${SPLITS}$1`);
    c.modResults.contents = gradle;
    return c;
  });
}

// Aturan R8 tambahan (lihat butir 4 di atas). Hanya konstruktor yang dipanggil lewat refleksi yang dijaga, bukan seluruh pustaka
const R8_MARK = '# cuanku-release-build';
const R8_RULES = `
${R8_MARK}: WorkManager membuat database (Room) dan pekerja lewat refleksi (Log Q-432)
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.ListenableWorker { public <init>(android.content.Context, androidx.work.WorkerParameters); }
-keep class * extends androidx.work.InputMerger { <init>(); }
`;

// Kode galat modul Expo (mis. "ERR_PICKER_CANCELLED" saat pemilih folder dibatalkan) dibentuk dari NAMA kelas galatnya
// (`CodedException` memakai simpleName). R8 menyingkat nama kelas, sehingga di build rilis kodenya berubah dan aplikasi
// tidak mengenalinya: batal memilih folder tampil sebagai "Tidak bisa mengirim …" (temuan di HP pemilik 01/12/2026, Log
// Q-439). Hanya namanya yang dijaga; isi kelas tetap diperkecil R8
const R8_CODED_MARK = '# cuanku-coded-exception';
const R8_CODED_RULES = `
${R8_CODED_MARK}: nama kelas galat Expo = kode galat yang dibaca JS (Log Q-439)
-keepnames class * extends expo.modules.kotlin.exception.CodedException
`;

function withWorkManagerR8Rules(config) {
  return withDangerousMod(config, [
    'android',
    (c) => {
      const file = path.join(c.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      let rules = fs.readFileSync(file, 'utf8');
      // Setiap kelompok aturan ditambahkan sekali (bertanda), juga ke folder android yang sudah pernah dibuat
      for (const [mark, block] of [
        [R8_MARK, R8_RULES],
        [R8_CODED_MARK, R8_CODED_RULES],
      ]) {
        if (!rules.includes(mark)) rules = `${rules.trimEnd()}
${block}`;
      }
      fs.writeFileSync(file, rules);
      return c;
    },
  ]);
}

function withVariantLabel(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    // Nama aplikasi di layar HP dari placeholder Gradle (UAT: "Cuanku PoS UAT", lainnya: nama dari app.json)
    if (app) app.$['android:label'] = '${appLabel}';
    return c;
  });
}

module.exports = function withReleaseBuild(config) {
  return withWorkManagerR8Rules(withVariantLabel(withReleaseGradle(config)));
};
