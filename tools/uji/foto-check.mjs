// Uji alur foto produk + foto QRIS toko (Log Q-104, Q-218) di pratinjau web: jalur galeri lewat pemilih file browser
// (kamera tidak bisa diuji di web; di HP kamera & potong persegi dicoba pemilik). 2 ukuran × 2 mode (`one` = 393 saja).
// Data sendiri: produk contoh, keranjang di draf, gambar uji di tools/uji/data.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const FOTO = fileURLToPath(new URL('./data/foto-uji.jpg', import.meta.url));
const QRIS = fileURLToPath(new URL('./data/qris-uji.png', import.meta.url));
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';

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
    const press = (l) =>
      page.evaluate((l) => {
        const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l));
        all.at(-1)?.click();
        return all.length > 0;
      }, l);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    // [Pilih dari galeri] membuka pemilih file browser; file uji dipilih otomatis lalu ditunggu sampai selesai diolah
    const chooseFile = async (file) => {
      const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), press('Pilih dari galeri')]);
      await chooser.accept([file]);
      await sleep(2500);
      // Foto produk diatur dulu di layar potong sendiri (Log Q-385): langsung [Selesai] (foto QRIS tidak lewat layar ini)
      if (await has('Atur foto produk')) {
        await press('Selesai');
        await sleep(2500);
      }
    };
    const products = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]'));
    const imgCount = () => page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => i.src.startsWith('data:image/webp') && i.getClientRects().length).length);

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    const kopi = (await products()).find((p) => p.name === 'Kopi ABC Susu');

    // 1. Edit Produk: [Tambah Foto] → lembar Ambil foto / Pilih dari galeri → foto tampil + [Ganti foto] [Hapus foto]
    await open(`/p06?id=${kopi.id}`);
    await press('Tambah Foto');
    await sleep(500);
    ok(`${tag} [Tambah Foto] → lembar kamera / galeri`, (await has('Ambil foto')) && (await has('Pilih dari galeri')));
    await chooseFile(FOTO);
    ok(`${tag} foto dipilih → pratinjau + [Ganti foto] [Hapus foto]`, (await imgCount()) >= 1 && (await has('Ganti foto')) && (await has('Hapus foto')));
    await layout(`${tag} P-06 foto`);
    ok(`${tag} belum disimpan → produk belum berfoto`, !(await products()).find((p) => p.id === kopi.id)?.photo);
    await press('Simpan Perubahan');
    await sleep(1200);
    const saved = (await products()).find((p) => p.id === kopi.id);
    ok(`${tag} [Simpan Perubahan] → foto tersimpan (WebP)`, !!saved?.photo?.startsWith('data:image/webp'), `${saved?.photo?.slice(0, 22)} ${saved?.photo?.length}`);

    // 2. Kartu produk di Kelola Produk & Catat Transaksi memakai fotonya
    await open('/p01');
    ok(`${tag} Kelola Produk: kartu Kopi berfoto`, (await imgCount()) === 1);
    await open('/t01');
    ok(`${tag} Catat Transaksi: kartu Kopi berfoto`, (await imgCount()) === 1);

    // 3. Hapus foto → disimpan → kartu kembali ke ikon
    await open(`/p06?id=${kopi.id}`);
    await press('Hapus foto');
    await sleep(400);
    ok(`${tag} [Hapus foto] → kembali [Tambah Foto]`, (await has('Tambah Foto')) && !(await has('Ganti foto')));
    await press('Simpan Perubahan');
    await sleep(1200);
    ok(`${tag} disimpan → foto produk terhapus`, !(await products()).find((p) => p.id === kopi.id)?.photo);

    // 4. Foto QRIS toko: Atur gambar QRIS → galeri → tersimpan, Pembayaran QRIS memakai foto itu (tanpa label contoh)
    await open('/u02');
    await press('Atur gambar QRIS');
    await sleep(500);
    await chooseFile(QRIS);
    ok(`${tag} foto QRIS dipasang → toast + tersimpan`, (await has('Gambar QRIS toko dipasang')) && (await page.evaluate(() => JSON.parse(localStorage.getItem('setting.qris') || 'null')?.kind)) === 'foto');
    await page.evaluate((id) => localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id, qty: 2, mode: 'sisa' }], updatedAt: new Date().toISOString() })), kopi.id);
    await open('/t08');
    await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].find((e) => e.getAttribute('aria-label') === 'QRIS')?.click());
    await sleep(700);
    ok(`${tag} Pembayaran QRIS memakai foto QRIS toko`, (await imgCount()) === 1 && !(await has('QRIS contoh (tidak bisa dipindai)')) && (await has('Pembayaran QRIS diterima')));
    await layout(`${tag} T-08 foto QRIS`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();
