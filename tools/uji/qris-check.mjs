// Uji alur QRIS (pemilik 12/11/2026, Log Q-217; QRIS contoh dihapus Q-410, diganti gambar QRIS uji): terkunci sebelum diatur → [Atur gambar QRIS] di Pengaturan Toko
// (tersimpan) → Pembayaran QRIS (gambar + nominal) → [Pembayaran QRIS diterima] → Nota, MDR tercatat → hapus gambar →
// terkunci lagi. 2 ukuran × 2 mode (argumen `one` = 393 saja). Data sendiri: produk contoh + keranjang di draf.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { QRIS_TES } from './qris-tes.mjs';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';
const rp = (s) => Number(String(s).replace(/[^0-9]/g, ''));

for (const [w, h] of one ? [[393, 780]] : [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const norm = (s) => s.replace(/\u2060/g, '').replace(/\u00A0/g, ' ');
    const text = () => page.evaluate(() => document.body.innerText).then(norm);
    const has = async (s) => (await text()).includes(s);
    const press = (l, role) =>
      page.evaluate(
        (l, role) => {
          const all = [...document.querySelectorAll(role ? `[role=${role}]` : '[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l));
          all.at(-1)?.click();
          return all.length > 0;
        },
        l,
        role,
      );
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const rowValue = (label) =>
      page.evaluate((label) => {
        const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === label && e.getClientRects().length).at(-1);
        return l?.parentElement ? l.parentElement.innerText.replace(label, '').trim() : null;
      }, label);

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    // MDR 0,7% tersimpan (Q-216) supaya Biaya MDR transaksi QRIS bisa dicek
    await page.evaluate(() => {
      localStorage.setItem('setting.mdr', '0,7');
      const ps = JSON.parse(localStorage.getItem('db.products'));
      const id = (n) => ps.find((p) => p.name === n).id;
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Teh Botol 450 ml'), qty: 3, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
    });

    // 1. Sebelum diatur: QRIS terkunci, ditekan → dijelaskan
    await open('/t08');
    await press('QRIS', 'radio');
    await sleep(500);
    ok(`${tag} QRIS belum diatur → terkunci + dijelaskan`, (await has('QRIS belum bisa dipakai')) && !(await has('Pembayaran QRIS diterima')));

    // 2. Pengaturan Toko → [Atur gambar QRIS]: hanya kamera / galeri (QRIS contoh dihapus, Log Q-410)
    await open('/u02');
    await press('Atur gambar QRIS');
    await sleep(600);
    ok(`${tag} Atur gambar QRIS → pilihan kamera & galeri saja`, (await has('Ambil foto')) && (await has('Pilih dari galeri')) && !(await has('Pakai QRIS contoh')));
    // Foto dari galeri tidak bisa dipilih di uji otomatis: gambar QRIS uji dipasang langsung di penyimpanan
    await page.evaluate((qris) => localStorage.setItem('setting.qris', qris), QRIS_TES);
    await open('/u02');
    ok(`${tag} QRIS toko tersimpan → gambar tampil`, (await page.$('[aria-label="Gambar QRIS toko"]')) !== null && !(await has('Belum diatur. Selama belum diatur')));
    // QRIS contoh yang pernah dipasang (nilai lama) dibaca sebagai belum diatur
    await page.evaluate(() => localStorage.setItem('setting.qris', JSON.stringify({ kind: 'contoh' })));
    await open('/u02');
    ok(`${tag} QRIS contoh lama → belum diatur`, await has('Belum diatur. Selama belum diatur'));
    await page.evaluate((qris) => localStorage.setItem('setting.qris', qris), QRIS_TES);

    // 3. Pembayaran QRIS: gambar + nominal = Total; [Pembayaran QRIS diterima] → Nota, tersimpan QRIS + MDR
    await open('/t08');
    const total = rp(await rowValue('Total'));
    await press('QRIS', 'radio');
    await sleep(600);
    const t = await text();
    ok(`${tag} QRIS dipilih → gambar QRIS + "membayar Rp${total}" + tombol diterima`, (await page.$('[aria-label="Gambar QRIS toko"]')) !== null && t.includes('Minta pembeli memindai dan membayar') && rp(t.split('memindai dan membayar')[1]?.split(',')[0]) === total && t.includes('Pembayaran QRIS diterima') && !t.includes('Uang Diterima'), `${total}`);
    await layout(`${tag} T-08 QRIS`);
    await press('Pembayaran QRIS diterima');
    await sleep(1500);
    const tx = await page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]').at(-1));
    const mdr = Math.floor((total * 70 + 5000) / 10000);
    ok(`${tag} tersimpan sebagai QRIS → Nota; Biaya MDR 0,7% = Rp${mdr}`, page.url().includes('/t10') && tx?.paymentMethod === 'QRIS' && tx?.total === total && tx?.mdrFee === mdr, `${page.url()} ${tx?.paymentMethod} ${tx?.mdrFee}`);

    // 4. Hapus gambar QRIS → terkunci lagi
    await open('/u02');
    await press('Hapus gambar QRIS');
    await sleep(500);
    await page.evaluate(() => [...document.querySelectorAll('[role=button]')].filter((e) => e.getAttribute('aria-label') === 'Hapus' && e.getClientRects().length).at(-1)?.click());
    await sleep(600);
    await open('/u02');
    ok(`${tag} hapus gambar QRIS → kembali "Belum diatur"`, await has('Belum diatur. Selama belum diatur'));
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();
