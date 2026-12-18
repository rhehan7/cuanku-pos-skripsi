// Uji fungsi halaman K-04 Keypad Rupiah di Chrome headless.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 360, height: 760, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const press = (label, role = 'button') => page.evaluate((l, r) => {
  const el = [...document.querySelectorAll(`[role=${r}]`)].find((e) => (e.getAttribute('aria-label') || '') === l || (e.getAttribute('aria-label') || '').startsWith(l + ':'));
  el?.click(); return !!el;
}, label, role);
const keys = async (...ks) => { for (const k of ks) { if (!(await press(k))) throw new Error('tombol ' + k); await sleep(120); } };
const label = (prefix) => page.evaluate((p) => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '').find((l) => l.startsWith(p)), prefix);
const body = () => page.evaluate(() => document.body.innerText);
const out = [];
await page.goto('http://localhost:8081/', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto('http://localhost:8081/k04', { waitUntil: 'networkidle0' });
await sleep(1500);

// Form: Harga Jual
await press('Harga Jual'); await sleep(800);
out.push(`Keypad Rupiah tampil (ada 000, tanpa koma): ${!!(await label('tiga nol'))} / koma ${!!(await label('koma'))}`);
await keys('tiga nol'); await sleep(200);
out.push(`000 saat kosong → pesan: ${(await body()).includes('Ketik angka dulu sebelum 000')}`);
await keys('0'); await sleep(200);
out.push(`0 saat kosong → pesan: ${(await body()).includes('Angka pertama tidak bisa 0')}`);
await keys('3', '0', '5', '0', '0');
out.push(`Ketik 30500 → ${await label('Harga Jual')}`);
await keys('Hapus', 'Hapus', 'Hapus', '2', 'tiga nol');
out.push(`Hapus×3, 2, 000 → ${await label('Harga Jual')}`);
// Pindah ke Stok Awal: keypad berganti ke Keypad Jumlah
await press('Stok Saat Ini'); await sleep(800);
out.push(`Stok Saat Ini → Keypad Jumlah (ada ¼): ${!!(await label('seperempat'))}, 000 hilang: ${!(await label('tiga nol'))}`);
out.push(`Sebelum stok diisi, Harga Beli tampil? ${!!(await label('Harga Beli Stok Saat Ini'))}`);
await keys('2'); await sleep(300);
out.push(`Stok 2 kg → Harga Beli tampil? ${!!(await label('Harga Beli Stok Saat Ini'))}`);
await press('Harga Beli Stok Saat Ini'); await sleep(800);
await keys('2', '6', 'tiga nol');
out.push(`Harga Beli → ${await label('Harga Beli Stok Saat Ini')}`);
await keys('Tutup keypad'); await sleep(500);
// Mode ubah
const ubahBefore = (await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '').filter((l) => l.startsWith('Harga Jual')))).at(-1);
await page.evaluate(() => [...document.querySelectorAll('[role=button]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Harga Jual')).at(-1).click());
await sleep(800);
await keys('3', '2', 'tiga nol');
const ubahAfter = (await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '').filter((l) => l.startsWith('Harga Jual')))).at(-1);
out.push(`Mode ubah: ${ubahBefore} → ketik 3,2,000 → ${ubahAfter}`);
await keys('Tutup keypad'); await sleep(400);

// Dialog: Uang Diterima
await press('Dialog', 'radio'); await sleep(800);
const btn = () => page.evaluate(() => {
  const b = [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Simpan Transaksi'));
  return `${b?.getAttribute('aria-disabled') === 'true' || b?.getAttribute('aria-label')?.includes('kurang') ? 'nonaktif' : 'aktif'}`;
});
out.push(`Dialog awal: tombol ${await btn()}, alasan "Isi uang diterima dulu": ${(await body()).includes('Isi uang diterima dulu')}`);
await keys('5', '0', 'tiga nol');
out.push(`Uang 50.000: tombol ${await btn()}, "masih kurang Rp7.500": ${(await body()).includes('Uang diterima masih kurang Rp7.500')}`);
await keys('kosongkan'.replace('k', 'K'), '6', '0', 'tiga nol');
const b2 = await body();
out.push(`Uang 60.000: tombol ${await btn()}, Kembalian Rp2.500: ${/Kembalian\s*Rp2\.500/.test(b2)}`);
await keys('9', '9', '9', '9', '9');
out.push(`Lebih dari 9 angka → pesan batas: ${(await body()).includes('Rp999.999.999')}`);
await page.screenshot({ path: 'k04-dialog.png' });
console.log(out.join('\n'));
await browser.close();
