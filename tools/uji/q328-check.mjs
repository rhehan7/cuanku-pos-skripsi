// Log Q-328: R-02a Pilih produk untuk Rencana Belanja, 393 & 360 × 2 mode, data sendiri.
// Alur: Rencana [+ Tambah] → daftar produk → tekan produk → R-02 (produk terkunci) → [Simpan] → kembali ke daftar, produk
// itu kini "Sudah ada di Rencana" dan ditekan → dijelaskan; Kembali tanpa mengubah dari isian tidak ditanya; tata letak.
// Pembanding UAT: /r02 tanpa produk tetap versi lama (kolom Produk). Gambar halaman: q328-<mode>-<lebar>.png.
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const checker = readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');

for (const [w, h] of [
  [393, 780],
  [360, 800],
]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const page = await (await browser.createBrowserContext()).newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const has = async (s) => (await text()).includes(s);
    const press = (l, exact = false) =>
      page.evaluate(
        (l, exact) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => {
            const a = (e.getAttribute('aria-label') || '').replace(/\u2060/g, '');
            return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
          });
          all.at(-1)?.click();
          return all.length > 0;
        },
        l,
        exact,
      );
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);

    await open('/r01?tab=rencana');
    await press('Tambah', true);
    await sleep(1200);
    ok(`${tag} [+ Tambah] di tab Rencana → daftar Pilih produk`, page.url().includes('/r02-pilih') && (await has('Pilih produk yang ingin dibeli.')), page.url());
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} R-02a`));
    await page.screenshot({ path: `q328-${mode}-${w}.png` });
    // Cari
    await page.type('input', 'gula');
    await sleep(500);
    ok(`${tag} cari "gula" → hanya Gula Pasir`, (await has('Gula Pasir')) && !(await has('Kopi Kapal Api')));
    await page.evaluate(() => {
      const input = document.querySelector('input');
      input.select();
    });
    await page.keyboard.press('Backspace');
    await sleep(400);
    // Pilih Kopi → R-02 produk terkunci
    await press('Kopi Kapal Api Mix');
    await sleep(1200);
    ok(`${tag} tekan produk → isian dengan produk terkunci (tanpa kolom Pilih produk)`, page.url().includes('/r02') && !page.url().includes('pilih') && (await has('Kopi Kapal Api Mix')) && !(await has('Pilih produk')), page.url());
    // Kembali tanpa mengubah → langsung ke daftar (tanpa dialog Keluar tanpa menyimpan)
    await press('Kembali', true);
    await sleep(1000);
    ok(`${tag} Kembali tanpa mengubah → daftar, tanpa dialog`, page.url().includes('/r02-pilih') && !(await has('Keluar tanpa menyimpan')), page.url());
    await press('Kopi Kapal Api Mix');
    await sleep(1200);
    await press('Simpan', true);
    await sleep(1500);
    ok(`${tag} [Simpan] → kembali ke daftar + pesan`, page.url().includes('/r02-pilih') && (await has('ditambahkan ke Rencana Belanja')), page.url());
    ok(`${tag} produk yang baru ditambahkan bertanda "Sudah ada di Rencana"`, await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith('Kopi Kapal Api Mix') && (e.getAttribute('aria-label') || '').includes('Sudah ada di Rencana Belanja'))));
    // Kartunya (label "Kopi …, Stok …"), bukan pesan "Kopi … ditambahkan" yang masih tampil
    await press('Kopi Kapal Api Mix, Stok');
    await sleep(700);
    ok(`${tag} produk di Rencana ditekan → dijelaskan, tetap di daftar`, page.url().includes('/r02-pilih') && (await has('sudah ada di Rencana Belanja')), page.url());
    await press('Kembali', true);
    await sleep(1200);
    ok(`${tag} Kembali dari daftar → tab Rencana berisi Kopi`, page.url().includes('/r01') && (await has('Kopi Kapal Api Mix')), page.url());
    // Pembanding UAT: versi lama
    await open('/r02');
    ok(`${tag} pembanding UAT /r02: kolom Produk versi lama`, await has('Pilih produk'));
    await page.close();
  }
}
console.log(out.join('\n'));
await browser.close();
