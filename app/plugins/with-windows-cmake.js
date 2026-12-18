/**
 * Config plugin: build Android di Windows memakai CMake 4.1.2 (Android SDK, ninja 1.12.1) untuk semua modul native.
 *
 * Alasan (Log Q-189, 10/11/2026): saat kompilasi C++ pustaka React Native (mis. react-native-gesture-handler), CMake
 * menyisipkan alamat lengkap file sumber ke dalam folder hasil kompilasi, sehingga alamatnya ±330 karakter, melewati
 * batas lama Windows 260 karakter. Windows sudah mendukung alamat panjang bila "LongPathsEnabled" dinyalakan (pengaturan
 * sistem, dinyalakan pemilik 10/11/2026), tetapi ninja bawaan CMake 3.22.1 (versi bawaan Android Gradle) belum memakai
 * dukungan itu; ninja ≥ 1.12 sudah.
 *
 * Caranya lewat `cmake.dir` di `android/local.properties` (tempat pengaturan khusus satu laptop, dibaca Android Gradle
 * untuk semua modul). Hanya ditulis saat prebuild di Windows dan bila CMake 4.1.2 terpasang di Android SDK; laptop/server
 * lain (mis. EAS Build di Linux) memakai versi bawaan. Ditaruh di config plugin karena folder `android/` dibuat ulang
 * oleh `npx expo prebuild` (tidak di-commit).
 * Syarat di laptop: `sdkmanager "cmake;4.1.2"` dan LongPathsEnabled = 1.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const CMAKE_VERSION = '4.1.2';

function sdkDir() {
  return process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk');
}

module.exports = function withWindowsCmake(config) {
  return withDangerousMod(config, [
    'android',
    (c) => {
      const cmakeDir = path.join(sdkDir(), 'cmake', CMAKE_VERSION);
      if (process.platform !== 'win32' || !fs.existsSync(cmakeDir)) return c;
      const file = path.join(c.modRequest.platformProjectRoot, 'local.properties');
      const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      // Baris cmake.dir lama diganti; garis miring biasa supaya tidak perlu escape gaya file .properties
      const kept = old.split(/\r?\n/).filter((line) => line && !line.startsWith('cmake.dir='));
      kept.push(`cmake.dir=${cmakeDir.replace(/\\/g, '/')}`);
      fs.writeFileSync(file, `${kept.join('\n')}\n`);
      return c;
    },
  ]);
};
