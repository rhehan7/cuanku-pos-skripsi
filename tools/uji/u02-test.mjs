// Uji U-02 Pengaturan Toko.
import puppeteer from 'puppeteer-core';
import { QRIS_TES } from './qris-tes.mjs';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
// Dialog browser (mis. "Tinggalkan situs?" dari pencegah keluar Isi Jumlah) dijawab otomatis
page.on('dialog', (d) => d.accept());
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (l, role = 'button') => page.evaluate((l, r) => {
  const el = [...document.querySelectorAll(`[role=${r}]`)].find((e) => (e.getAttribute('aria-label') || '').startsWith(l));
  el?.click(); return !!el;
}, l, role);
const body = () => page.evaluate(() => document.body.innerText);
// Kolom pilihan ▼ (Pengaturan Toko ringkas, Log Q-307): buka kolom `field`, lalu tekan pilihan berawalan `option` di lembar
const pick = async (field, option) => {
  await page.evaluate((f) => [...document.querySelectorAll(`[aria-label^="${f}:"]`)].find((e) => e.getClientRects().length)?.click(), field);
  await sleep(700);
  return click(option, 'radio');
};
const out = [];
await page.goto('http://localhost:8081/', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
// Dashboard → Pengaturan
await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' }); await sleep(1500);
await click('Pengaturan Toko'); await sleep(1500);
out.push(`Dashboard → ${page.url().replace('http://localhost:8081', '')}`);
let b = await body();
out.push(`Bagian: ${['Tampilan di HP ini', 'Harga', 'Nota dan printer', 'QRIS', 'Pengaturan fitur'].map((s) => `${s}=${b.includes(s)}`).join(' ')}`);
// Pembulatan Mati → arah hilang
await pick('Pembulatan harga', 'Mati. Harga tidak dibulatkan'); await sleep(500);
b = await body();
out.push(`Pembulatan Mati → arah disembunyikan: ${!b.includes('Arah pembulatan')}, toast: ${b.includes('Pembulatan diubah ke Mati')}`);
// Log Q-100: pilihan tersimpan di HP dan dipakai halaman harga (Isi Jumlah Telur Rp28.000/kg, 0,6 kg = Rp16.800)
// Klik hanya tombol yang terlihat: halaman sebelumnya tetap ada (tersembunyi) di tumpukan halaman versi web
const tap = (l) => page.evaluate((l) => { const el = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length).find((e) => (e.getAttribute('aria-label') || '').startsWith(l)); el?.click(); return !!el; }, l);
const telurPrice = async () => {
  await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' }); await sleep(1200);
  await tap('Catat Transaksi'); await sleep(1300);
  await tap('Telur Ayam'); await sleep(1300);
  for (const k of ['0', 'koma', '6']) { await tap(k); await sleep(120); }
  await sleep(400);
  // Angka di baris "Harga" Isi Jumlah (rincian di bawahnya juga memuat angka sebelum dibulatkan)
  const t = await body();
  return t.slice(t.lastIndexOf('\nHarga\n')).split('\n')[2] ?? '';
};
await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' }); await sleep(1000);
out.push(`Pembulatan Mati tersimpan setelah dibuka lagi: ${!(await body()).includes('Arah pembulatan')}`);
await page.goto('http://localhost:8081/p01', { waitUntil: 'networkidle0' }); await sleep(1000);
await click('Isi 13 produk contoh'); await sleep(1000);
out.push(`Isi Jumlah memakai pembulatan Mati (Rp16.800): ${(await telurPrice()) === 'Rp16.800'}`);
await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' }); await sleep(1000);
await pick('Pembulatan harga', 'Per item'); await sleep(400);
out.push(`Per item → arah tampil lagi: ${(await body()).includes('Arah pembulatan')}`);
out.push(`Isi Jumlah memakai Per item ke atas (Rp17.000): ${(await telurPrice()) === 'Rp17.000'}`);
await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' }); await sleep(1000);
// Sakelar
await page.evaluate(() => document.querySelector('[role=switch], input[type=checkbox]')?.click()); await sleep(500);
out.push(`Sakelar rincian hemat → toast: ${(await body()).includes('Rincian hemat tidak dicetak')}`);
// QRIS
// QRIS toko dipasang langsung (gambar uji; QRIS contoh dihapus, Log Q-410)
await page.evaluate((qris) => localStorage.setItem('setting.qris', qris), QRIS_TES);
await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' }); await sleep(1000);
out.push(`QRIS toko terpasang → gambar tampil: ${(await page.$('[aria-label="Gambar QRIS toko"]')) !== null}`);
await click('Hapus gambar QRIS'); await sleep(500);
out.push(`Hapus QRIS → dialog: ${(await body()).includes('Hapus gambar QRIS?')}`);
await page.evaluate(() => [...document.querySelectorAll('[role=button]')].filter((e) => e.getAttribute('aria-label') === 'Hapus').at(-1)?.click()); await sleep(500);
out.push(`Konfirmasi hapus → belum diatur: ${(await body()).includes('Belum diatur. Selama belum diatur')}`);
// MDR
await click('Persentase MDR QRIS'); await sleep(900);
await click('Kosongkan'); await click('1'); await sleep(100);
await click('koma'); await click('5'); await click('2'); await sleep(300);
// 1,52 = 2 angka desimal, masih boleh (batas: paling banyak 2 angka di belakang koma)
out.push(`MDR 1,52 diterima: ${!(await body()).includes('Paling banyak 2 angka')}`);
await click('Selesai'); await sleep(700);
b = await body();
out.push(`MDR disimpan → toast: ${/MDR QRIS disimpan: 1,5\d?%/.test(b)} | contoh: ${b.match(/Contoh: [^.]*%[^.]*\./)?.[0]}`);
// MDR benar-benar tersimpan di HP (12/11/2026; sebelumnya hanya pratinjau): dibuka lagi → contoh tetap memakai 1,52%
await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' }); await sleep(1000);
out.push(`MDR tersimpan setelah dibuka lagi: ${(await body()).includes('Contoh: 1,52% dari Rp100.000')}`);
// Lembar Atur gambar QRIS: kamera & galeri saja (QRIS contoh dihapus, Log Q-410); alur bayar QRIS diuji di qris-check
await click('Atur gambar QRIS'); await sleep(500);
out.push(`Atur QRIS → tanpa pilihan QRIS contoh: ${!(await body()).includes('Pakai QRIS contoh')}`);
await click('Tutup'); await sleep(400);
// Nama di nota & teks penutup tersimpan di HP (Log Q-215 A); kosong → kembali ke bawaan dengan penjelasan
const input = (l) => page.evaluateHandle((l) => [...document.querySelectorAll('input, textarea')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l)), l);
const retype = async (l, text) => {
  const el = await input(l);
  await el.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  if (text) await page.keyboard.type(text);
  await page.evaluate((e) => e.blur(), el);
  await sleep(500);
};
const valueOf = (l) => page.evaluate((l) => [...document.querySelectorAll('input, textarea')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l))?.value, l);
out.push(`Kolom berlabel "Nama di nota": ${(await body()).includes('Nama di nota') && (await body()).includes('Nama resmi toko diatur tim Cuanku.')}`);
await retype('Nama di nota', 'Warung Pak Huri');
out.push(`Nama di nota diubah → toast: ${(await body()).includes('Nama di nota disimpan.')}`);
await retype('Teks penutup nota', 'Sampai jumpa lagi');
out.push(`Teks penutup diubah → toast: ${(await body()).includes('Teks penutup nota disimpan.')}`);
await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' }); await sleep(1000);
out.push(`Nama di nota & penutup tersimpan setelah dibuka lagi: ${(await valueOf('Nama di nota')) === 'Warung Pak Huri' && (await valueOf('Teks penutup nota')) === 'Sampai jumpa lagi'}`);
out.push(`Sakelar rincian hemat tersimpan (mati): ${await page.evaluate(() => { const s = document.querySelector('[role=switch], input[type=checkbox]'); return s ? !(s.checked ?? s.getAttribute('aria-checked') === 'true') : false; })}`);
await retype('Nama di nota', '');
out.push(`Nama di nota dikosongkan → kembali ke nama toko + dijelaskan: ${(await body()).includes('Nama di nota kosong, jadi kembali ke nama toko') && (await valueOf('Nama di nota')) === 'Toko Kelontong Pak Huri'}`);
await retype('Teks penutup nota', '');
out.push(`Penutup dikosongkan → kembali ke bawaan: ${(await valueOf('Teks penutup nota')) === 'Terima kasih telah berbelanja'}`);
// Perbarui
// Tombol hanya ada bila HP sudah diaktifkan ke toko (di uji ini belum); alurnya diuji di U-03 dengan server CMS
const canRefresh = await click('Perbarui pengaturan'); await sleep(1600);
out.push(canRefresh ? `Perbarui → toast: ${(await body()).includes('Pengaturan fitur sudah yang terbaru')}` : 'LEWAT Perbarui pengaturan (HP belum diaktifkan; diuji di U-03)');
// Tangkapan layar penuh kedua mode
for (const mode of ['Klasik', 'Modern']) {
  await click(mode, 'radio'); await sleep(700);
  const full = await page.evaluate(() => { let m = 0; document.querySelectorAll('div').forEach((d) => { if (d.scrollHeight > d.clientHeight + 4 && getComputedStyle(d).overflowY !== 'visible') m = Math.max(m, d.scrollHeight); }); return m; });
  await page.setViewport({ width: 393, height: Math.max(780, full + 80), deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await sleep(500);
  await page.screenshot({ path: `u02-${mode}.png` });
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await sleep(400);
}
console.log(out.join('\n'));
await browser.close();
