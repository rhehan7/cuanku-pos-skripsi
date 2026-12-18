/**
 * Config plugin: bilah navigasi HP (tombol ◁ ○ □ / garis gestur) transparan penuh dengan tombol selalu gelap
 * (pemilik 29/11/2026, Log Q-411).
 *
 * Aplikasi sudah edge-to-edge (Expo SDK 58): halaman menggambar sampai ke bawah layar dan bagian paling bawah (bar tombol,
 * keypad, panel) sudah memberi jarak aman `insets.bottom`, jadi latar bilah navigasi tinggal mengikuti bagian yang persis
 * di atasnya bila bilahnya transparan. Yang menghalangi:
 * 1. "Kontras bilah navigasi" bawaan Android 10+ (`enforceNavigationBarContrast`, bawaan true): di mode 3 tombol Android
 *    menambah lapisan setengah tembus pandang di belakang tombol, sehingga warnanya tidak sama dengan halaman.
 * 2. Warna tombol ditentukan React Native dari mode gelap HP (`isAppearanceLightNavigationBars = !isDarkMode`, hanya
 *    selama kontras di atas menyala), jadi di mode gelap tombolnya terang dan hampir tidak terlihat di latar cerah
 *    aplikasi. Tema gelap aplikasi belum ada (ide pengembangan, Log Q-411), jadi tombol harus selalu gelap.
 * Caranya: tema aplikasi mematikan kontras itu dan meminta tombol gelap (`windowLightNavigationBar`). Karena kontrasnya
 * mati, React Native tidak lagi mengubah warna tombol, jadi nilai dari tema yang berlaku.
 *
 * Dialog/sheet (Modal React Native) punya jendela sendiri dengan tema `Theme.FullScreenDialog*` milik React Native, yang
 * tidak mewarisi tema aplikasi; tanpa langkah ini tombol bilah navigasi berubah terang saat dialog terbuka di HP bermode
 * gelap. Tema itu ditulis ulang di sini dengan nama yang sama (sumber daya aplikasi menang atas sumber daya pustaka).
 * Isinya disalin dari `react-native/ReactAndroid/src/main/res/views/modal/values/themes.xml` (RN 0.88); periksa lagi
 * saat React Native dinaikkan versinya.
 *
 * Aplikasi juga meminta Android 12+ selalu memakai mode terang untuknya (`setApplicationNightMode`, diingat Android), termasuk
 * gambar pembuka: tanpa ini mode gelap MIUI membalik latar gambar pembuka menjadi gelap, lalu Dashboard yang terang muncul
 * menyilaukan (pemilik 07/12/2026, Log Q-523; `forceDarkAllowed` di tema sudah dicoba, tidak dipatuhi MIUI). Berlaku mulai
 * aplikasi dibuka kedua kali. Dihapus saat tema gelap aplikasi dibuat.
 *
 * Batas: Android 8.0–9 (API 26–28) tidak mengenal pengaturan kontras; di sana React Native memakai lapisan warnanya
 * sendiri (putih di mode terang, gelap di mode gelap). Ditaruh di config plugin karena folder `android/` dibuat ulang oleh
 * `npx expo prebuild` (tidak di-commit). Tanpa pustaka tambahan (`expo-navigation-bar` tidak dipakai, aturan "buat sendiri").
 */
const { withAndroidStyles, withMainActivity } = require('expo/config-plugins');

// Pengaturan bilah navigasi yang dipakai tema aplikasi dan tema dialog. targetApi: atribut hanya dikenal mulai API itu
const NAV_BAR_ITEMS = [
  { name: 'android:navigationBarColor', value: '@android:color/transparent' },
  { name: 'android:enforceNavigationBarContrast', value: 'false', 'tools:targetApi': '29' },
  { name: 'android:windowLightNavigationBar', value: 'true', 'tools:targetApi': '27' },
];

// Tema dialog React Native (salinan isi aslinya + pengaturan bilah navigasi di atas)
const DIALOG_BASE_ITEMS = [
  { name: 'android:windowNoTitle', value: 'true' },
  { name: 'android:windowIsFloating', value: 'false' },
  { name: 'android:windowBackground', value: '@android:color/transparent' },
  { name: 'android:windowDrawsSystemBarBackgrounds', value: 'true' },
  { name: 'android:statusBarColor', value: '@android:color/transparent' },
];

function toItems(list) {
  return list.map(({ name, value, ...attrs }) => ({ $: { name, ...attrs }, _: value }));
}

// Isi item style diganti (bila sudah ada) atau ditambah, supaya prebuild berulang tidak menggandakan baris
function upsertItems(style, list) {
  const items = (style.item ?? []).filter((item) => !list.some((entry) => entry.name === item.$.name));
  style.item = [...items, ...toItems(list)];
}

function upsertStyle(styles, name, list) {
  const existing = styles.find((style) => style.$.name === name);
  if (existing) existing.item = toItems(list);
  else styles.push({ $: { name }, item: toItems(list) });
}

const LIGHT_ONLY = `
    // Mode terang untuk aplikasi ini, juga gambar pembuka (Log Q-523) // cuanku-mode-terang
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      getSystemService(android.app.UiModeManager::class.java).setApplicationNightMode(android.app.UiModeManager.MODE_NIGHT_NO)
    }`;

function withLightOnly(config) {
  return withMainActivity(config, (c) => {
    const { contents } = c.modResults;
    if (contents.includes('cuanku-mode-terang')) return c;
    const anchor = 'super.onCreate(null)';
    if (!contents.includes(anchor)) throw new Error(`with-system-bars: "${anchor}" tidak ditemukan di MainActivity`);
    c.modResults.contents = contents.replace(anchor, anchor + LIGHT_ONLY);
    return c;
  });
}

module.exports = function withSystemBars(config) {
  return withAndroidStyles(withLightOnly(config), (c) => {
    const resources = c.modResults.resources;
    resources.$ = { ...resources.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
    const styles = (resources.style ??= []);
    const appTheme = styles.find((style) => style.$.name === 'AppTheme');
    if (appTheme) upsertItems(appTheme, NAV_BAR_ITEMS);
    // Varian beranimasi (Slide/Fade) di React Native mewarisi tema ini lewat namanya, jadi ikut berubah
    upsertStyle(styles, 'Theme.FullScreenDialog', [...DIALOG_BASE_ITEMS, ...NAV_BAR_ITEMS]);
    return c;
  });
};
