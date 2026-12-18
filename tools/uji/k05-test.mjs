// Uji fungsi halaman K-05 (dialog, action sheet, bottom sheet, toast) + tangkapan layar.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const press = (l, role = 'button') => page.evaluate((l, r) => {
  const all = [...document.querySelectorAll(`[role=${r}]`)];
  const el = all.reverse().find((e) => { const a = e.getAttribute('aria-label') || e.innerText.trim(); return a === l || a.startsWith(l); });
  el?.click(); return !!el;
}, l, role);
const body = () => page.evaluate(() => document.body.innerText);
const out = [];
await page.goto('http://localhost:8081/k05', { waitUntil: 'networkidle0' });
await sleep(1500);
for (const mode of ['Klasik', 'Modern']) {
  await press(mode, 'radio'); await sleep(300);
  // Dialog berbahaya
  await press('Hapus Kopi ABC'); await sleep(500);
  let b = await body();
  out.push(`${mode} dialog Hapus: ${b.includes('Hapus Produk?') && b.includes('Riwayat transaksi dan laporan tetap tersimpan')}`);
  await page.screenshot({ path: `k05-${mode}-dialog.png` });
  await press('Batal'); await sleep(400);
  out.push(`${mode} [Batal] menutup: ${!(await body()).includes('Hapus Produk?')}`);
  // Dialog info
  await press('Hapus Gula Pasir'); await sleep(500);
  b = await body();
  out.push(`${mode} dialog belum bisa: ${b.includes('Produk Belum Bisa Dihapus') && b.includes('Stok masih 25 pcs')}`);
  await page.screenshot({ path: `k05-${mode}-info.png` });
  await press('OK'); await sleep(400);
  // Action sheet → Hapus → dialog → Hapus → toast
  await press('Kopi ABC, '); await sleep(600);
  b = await body();
  out.push(`${mode} action sheet: ${b.includes('Edit Produk') && b.includes('Hapus Produk') && b.includes('Batal')}`);
  await page.screenshot({ path: `k05-${mode}-sheet.png` });
  await press('Hapus Produk'); await sleep(600);
  await press('Hapus'); await sleep(600);
  b = await body();
  out.push(`${mode} hapus → toast: ${b.includes('Kopi ABC dihapus dari daftar produk')}`);
  await page.screenshot({ path: `k05-${mode}-toast.png` });
  // Bottom sheet
  await press('Kategori'); await sleep(800);
  b = await body();
  out.push(`${mode} bottom sheet: ${b.includes('Pilih kategori') && b.includes('Makanan Ringan') && b.includes('Tambah kategori baru')}`);
  await page.screenshot({ path: `k05-${mode}-bottom.png` });
  await press('Minuman', 'radio'); await sleep(500);
  // Jawaban ya/tidak (some), bukan elemen: elemen halaman tidak bisa dikirim balik dari browser, hasilnya selalu kosong
  out.push(`${mode} pilih Minuman → kolom: ${await page.evaluate(() => [...document.querySelectorAll('[role=button]')].some((e) => (e.getAttribute('aria-label') || '') === 'Kategori: Minuman'))}`);
  await sleep(4000);
}
console.log(out.join('\n'));
await browser.close();
