// Uji alur T-14 Edit Transaksi (Log Q-174), 2 ukuran × 2 mode (argumen `one` = 393 saja). Data sendiri: produk contoh +
// transaksi contoh; angka/stok dibandingkan dengan isi penyimpanan, bukan angka tetap. Alur: buka dari Detail, ← tanpa
// perubahan, ubah jumlah (Isi Jumlah mode edit), hapus barang, [+ Tambah Produk] (pilih produk → Isi Jumlah → kembali),
// "Tidak jadi diedit?", dialog Simpan Perubahan (perubahan, total, uang), tersimpan + stok + riwayat edit, PIN pemilik.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const PIN = '481920';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';
const rpText = (n) => `Rp${n.toLocaleString('id-ID')}`;

for (const [w, h] of one ? [[393, 780]] : [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    const warnings = [];
    page.on('console', (m) => {
      if (m.type() === 'error' && /cannot contain a nested|cannot be a descendant/.test(m.text())) warnings.push(m.text().slice(0, 120));
    });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const has = async (s) => (await text()).includes(s);
    const press = (l, x = true, last = false) =>
      page.evaluate(
        (l, x, last) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (x ? (e.getAttribute('aria-label') || '').replace(/\u2060/g, '') === l : (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l)));
          const e = last ? all.at(-1) : all[0];
          e?.click();
          return !!e;
        },
        l,
        x,
        last,
      );
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, true, true);
        await sleep(70);
      }
      await sleep(300);
    };
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const stored = () => page.evaluate(() => ({ txs: JSON.parse(localStorage.getItem('db.transactions') || '[]'), products: JSON.parse(localStorage.getItem('db.products') || '[]') }));
    const stockOf = (s, id) => s.products.find((p) => p.id === id)?.stock;

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh', false);
    await sleep(800);
    await open('/t12');
    await press('Isi transaksi contoh');
    await sleep(1500);
    let s = await stored();
    const tx = s.txs.find((t) => t.status === 'VALID' && t.paymentMethod === 'TUNAI' && t.items.length >= 2 && t.items.every((i) => i.unit === 'pcs'));
    const keep = tx.items[0];
    const drop = tx.items[1];
    const extra = s.products.find((p) => !p.archivedAt && p.unit === 'pcs' && p.stock >= 2 && !tx.items.some((i) => i.productId === p.id));
    const before = s;

    // 1. Dari Detail → Edit; ← tanpa perubahan langsung kembali
    await open(`/t13?id=${tx.id}`);
    await press('Edit Transaksi');
    await sleep(1200);
    ok(`${tag} [Edit Transaksi] → halaman Edit: judul nomor, tanggal & cara bayar tidak diubah`, page.url().includes('/t14') && (await has(`Edit ${tx.number}`)) && (await has('(tidak diubah)')) && (await has('Cara bayar: Tunai (tidak bisa diubah)')));
    await layout(`${tag} edit awal`);
    await press('Kembali');
    await sleep(900);
    ok(`${tag} ← tanpa perubahan → langsung kembali ke Detail`, page.url().includes('/t13') && !(await has('Tidak jadi diedit?')));

    // 2. Ubah jumlah barang pertama (+1) lewat Isi Jumlah mode edit
    await press('Edit Transaksi');
    await sleep(1200);
    await press(`Ubah ${keep.productName}`);
    await sleep(1200);
    ok(`${tag} [Ubah] → Isi Jumlah mode edit (Hapus dari Transaksi)`, page.url().includes('/t03') && page.url().includes('edit=') && (await has('Hapus dari Transaksi')));
    await keys([...String(keep.qty + 1)]);
    await press('Simpan', true, true);
    await sleep(1200);
    ok(`${tag} kembali ke Edit: tanda "Diubah", total sebelumnya`, page.url().includes('/t14') && (await has('· Diubah')) && (await has(`sebelumnya ${rpText(tx.total)}`)));

    // 3. Hapus barang kedua
    await press(`Hapus ${drop.productName}`);
    await sleep(600);
    ok(`${tag} [Hapus] → dihapus dari transaksi`, (await has(`${drop.productName} dihapus dari transaksi.`)) && !(await page.evaluate((n) => [...document.querySelectorAll('[aria-label]')].some((e) => e.getAttribute('aria-label') === `Hapus ${n}` && e.getClientRects().length), drop.productName)));

    // 4. [+ Tambah Produk] → pilih produk → Isi Jumlah → langsung kembali ke Edit
    await press('Tambah Produk');
    await sleep(1200);
    ok(`${tag} Tambah Produk: halaman pilih produk mode edit (tanpa bar keranjang, Scan tetap ada)`, page.url().includes('/t01') && (await has('Tambah Produk')) && !(await has('Lihat Keranjang')) && (await page.evaluate(() => [...document.querySelectorAll('[aria-label="Scan"]')].some((e) => e.getClientRects().length))));
    // [Scan] di mode edit membuka kamera untuk transaksi ini (Log Q-177), lalu kembali tanpa memindai
    await press('Scan');
    await sleep(1000);
    ok(`${tag} [Scan] mode edit → halaman Scan untuk transaksi ini`, page.url().includes('/t02') && page.url().includes(`edit=${tx.id}`));
    await press('Kembali');
    await sleep(900);
    await press(extra.name, false);
    await sleep(1200);
    await keys(['2']);
    await press('Tambah ke Transaksi', true, true);
    await sleep(1500);
    ok(`${tag} Tambah ke Transaksi → kembali ke Edit dengan tanda "Baru"`, page.url().includes('/t14') && (await has(extra.name)) && (await has('· Baru')));
    await layout(`${tag} edit berubah`);
    if (w === 393) await page.screenshot({ path: `shots/t14-${mode}.png` });

    // 5. ← dengan perubahan → "Tidak jadi diedit?" → [Lanjut edit] tetap di Edit
    await press('Kembali');
    await sleep(700);
    ok(`${tag} ← dengan perubahan → dialog "Tidak jadi diedit?"`, (await has('Tidak jadi diedit?')) && (await has('Ya, tidak jadi')));
    await press('Lanjut edit', true, true);
    await sleep(500);
    ok(`${tag} [Lanjut edit] → tetap di Edit`, page.url().includes('/t14') && !(await has('Tidak jadi diedit?')));

    // 6. Simpan Perubahan → dialog ringkasan → Simpan
    await press('Simpan Perubahan');
    await sleep(800);
    const dialog = await text();
    ok(`${tag} dialog: daftar perubahan + total lama/baru + uang`, dialog.includes('Simpan Perubahan?') && dialog.includes(`${keep.productName}: ${keep.qty} pcs → ${keep.qty + 1} pcs`) && dialog.includes(`${drop.productName} ${drop.qty} pcs dihapus`) && dialog.includes(`${extra.name} 2 pcs ditambahkan`) && dialog.includes('Total lama') && dialog.includes('Total baru') && /Kembalikan ke pembeli|Tagih ke pembeli/.test(dialog) && dialog.includes('Stok produk akan disesuaikan.'));
    await layout(`${tag} dialog simpan`);
    if (w === 393) await page.screenshot({ path: `shots/t14-dialog-${mode}.png` });
    await press('Simpan', true, true);
    await sleep(1500);
    s = await stored();
    const saved = s.txs.find((t) => t.id === tx.id);
    ok(`${tag} tersimpan: kembali ke Detail + pemberitahuan`, page.url().includes('/t13') && (await has('✓ Perubahan disimpan')));
    ok(`${tag} isi tersimpan: jumlah baru, barang dihapus, barang baru`, saved.items.length === 2 && saved.items[0].qty === keep.qty + 1 && saved.items[1].productId === extra.id && saved.items[1].qty === 2);
    ok(`${tag} stok: +1 keluar, barang dihapus kembali, barang baru keluar 2`, stockOf(s, keep.productId) === stockOf(before, keep.productId) - 1 && stockOf(s, drop.productId) === stockOf(before, drop.productId) + drop.qty && stockOf(s, extra.id) === stockOf(before, extra.id) - 2);
    ok(`${tag} Kembalian dihitung ulang = Bayar − Total baru`, saved.cashReceived >= saved.total ? saved.changeAmount === saved.cashReceived - saved.total : saved.changeAmount === 0);
    ok(`${tag} Detail: "Diedit 1 kali"`, await has('Diedit 1 kali'));
    await press('Diedit 1 kali', false);
    await sleep(500);
    ok(`${tag} riwayat edit dibuka: total sebelum → sesudah + perubahan`, (await has(`Total ${rpText(tx.total)} → ${rpText(saved.total)}`)) && (await has(`${drop.productName} ${drop.qty} pcs dihapus`)));

    // 7. PIN pemilik menyala → [Edit Transaksi] meminta PIN dulu
    const salt = randomUUID();
    await page.evaluate((v) => {
      localStorage.setItem('pin.salt', v.salt);
      localStorage.setItem('pin.hash', v.hash);
    }, { salt, hash: createHash('sha256').update(`${salt}:${PIN}`).digest('hex') });
    await open(`/t13?id=${tx.id}`);
    await press('Edit Transaksi');
    await sleep(800);
    ok(`${tag} PIN menyala → lembar PIN sebelum halaman Edit`, (await has('Masukkan PIN pemilik')) && (await has('untuk mengedit transaksi')) && page.url().includes('/t13'));
    await keys([...PIN]);
    await sleep(1200);
    ok(`${tag} PIN benar → halaman Edit`, page.url().includes('/t14'));

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
