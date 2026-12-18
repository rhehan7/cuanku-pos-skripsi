// Log Q-340, Q-378: paket produksi varian UAT dan pilot tidak memuat kode pratinjau. Log Q-412: paket edisi skripsi
// (`<varian>-skripsi`) juga tidak memuat kode CMS, aktivasi, dan PIN pemilik. Membuat paket Android (JavaScript,
// tanpa bytecode) lewat `expo export` untuk tiap varian (tidak butuh Metro yang menyala), lalu mencari teks yang hanya ada
// di kode pratinjau. Juga mencetak ukuran paket tiap varian untuk dibandingkan (ukuran pasti, tidak naik turun).
// Pakai (Node 22): node tools/uji/varian-check.mjs   [varian …]  (bawaan: pilot uat dev pilot-skripsi uat-skripsi)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APP = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../app');
const variants = process.argv.slice(2).length ? process.argv.slice(2) : ['pilot', 'uat', 'dev', 'pilot-skripsi', 'uat-skripsi'];
// Teks yang hanya ada di kode pratinjau (halaman pratinjau, bagian "Pratinjau" halaman aplikasi, data contoh)
const PREVIEW_ONLY = [
  'Pratinjau (bukan bagian aplikasi)',
  'Fondasi visual',
  'Alat uji printer thermal',
  'Keadaan contoh',
  'Isi transaksi contoh',
  'Isi pelanggan contoh',
  'Jadikan draf kemarin',
  'Air Mineral 600 ml',
  'Slamet Riyadi',
  'Contoh pembulatan Harga Modal',
];
const UAT_PAGE = 'Pembanding UAT';
// Teks yang hanya ada di kode edisi lengkap: panggilan server CMS, halaman Aktivasi, pengaturan & pita PIN pemilik,
// bagian Pengaturan fitur (Log Q-412)
const FULL_EDITION_ONLY = [
  '/api/v1/pengaturan',
  '/api/v1/laporan-kesalahan',
  'Kuota HP toko ini sudah penuh',
  'Paling aman bila HP juga dipegang kasir.',
  'PIN diingat',
  'Pengaturan fitur terakhir diperbarui',
];

const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond || !info ? '' : ` (${info})`));
};
const sizes = {};
for (const variant of variants) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), `cuanku-${variant}-`));
  // `uat-skripsi` = varian uat + edisi skripsi. Varian dev = variabel kosong (seperti Metro pengembangan); `npx` lewat shell
  // supaya jalan di Windows
  const [build, edition = ''] = variant.split('-');
  const env = { ...process.env, EXPO_PUBLIC_APP_VARIANT: build === 'dev' ? '' : build, EXPO_PUBLIC_APP_EDITION: edition };
  // windowsHide: proses anak tidak membuka jendela terminal yang berkedip di layar pemilik (pemilik 30/11/2026)
  execFileSync('npx', ['expo', 'export', '--platform', 'android', '--no-bytecode', '--output-dir', out], { cwd: APP, env, stdio: 'ignore', shell: true, windowsHide: true });
  const dir = path.join(out, '_expo/static/js/android');
  const file = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.js')));
  const bundle = fs.readFileSync(file, 'utf8');
  sizes[variant] = bundle.length;
  const leftovers = PREVIEW_ONLY.filter((text) => bundle.includes(text));
  if (build === 'dev') ok(`${variant}: alat pratinjau ada`, leftovers.length === PREVIEW_ONLY.length, `tidak ada: ${PREVIEW_ONLY.filter((t) => !leftovers.includes(t)).join(', ')}`);
  else ok(`${variant}: tanpa kode pratinjau`, leftovers.length === 0, `masih ada: ${leftovers.join(', ')}`);
  if (build === 'pilot') ok(`${variant}: tanpa Pembanding UAT`, !bundle.includes(UAT_PAGE));
  if (build === 'uat') ok(`${variant}: Pembanding UAT ada`, bundle.includes(UAT_PAGE));
  const fullOnly = FULL_EDITION_ONLY.filter((text) => bundle.includes(text));
  if (edition === 'skripsi') ok(`${variant}: tanpa kode CMS & PIN`, fullOnly.length === 0, `masih ada: ${fullOnly.join(', ')}`);
  else if (build !== 'dev') ok(`${variant}: kode CMS & PIN ada`, fullOnly.length === FULL_EDITION_ONLY.length, `tidak ada: ${FULL_EDITION_ONLY.filter((t) => !fullOnly.includes(t)).join(', ')}`);
  fs.rmSync(out, { recursive: true, force: true });
}
console.log(Object.entries(sizes).map(([v, n]) => `${v} ${n.toLocaleString('id-ID')} byte`).join(' · '));
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
