// Uji alur T-20 Kelola Pelanggan (dari [Ubah data pelanggan] di Pilih Pelanggan), 2 ukuran × 2 mode (`one` = 393 saja).
// Data sendiri: produk contoh + keranjang + pelanggan contoh; dicek lewat daftar, draf keranjang, dan data pelanggan.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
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
    const warnings = [];
    page.on('console', (m) => {
      if (m.type() === 'error' && /cannot contain a nested|cannot be a descendant/.test(m.text())) warnings.push(m.text().slice(0, 120));
    });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const norm = (s) => s.replace(/\u2060/g, '').replace(/\u00A0/g, ' ');
    const text = () => page.evaluate(() => document.body.innerText).then(norm);
    const has = async (s) => (await text()).includes(s);
    const pressExact = (l, last = false) =>
      page.evaluate(
        (l, last) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '') === l);
          const e = last ? all.at(-1) : all[0];
          e?.click();
          return !!e;
        },
        l,
        last,
      );
    const pressStarts = (l) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width).find((e) => (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l));
        e?.click();
        return !!e;
      }, l);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('transaksi.keranjang') || '{"items":[]}'));
    const customers = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.customers') || '[]'));
    // Baris pelanggan di halaman = tombol berlabel "nama, No. HP"
    const rows = () => page.evaluate(() => [...document.querySelectorAll('[role=button][aria-label]')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width).map((e) => e.getAttribute('aria-label').replace(/\u2060/g, '')).filter((l) => /, (Belum ada No\. HP|08[\d ]+)$/.test(l)));
    const type = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      if (value) await hnd.type(value);
      await sleep(300);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);
    await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products'));
      const id = (n) => ps.find((p) => p.name === n).id;
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Kopi ABC Susu'), qty: 2, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
    });
    await open('/u01');
    await pressExact('Catat Transaksi');
    await sleep(1300);
    await pressExact('Lihat Keranjang');
    await sleep(1300);
    await pressExact('Isi pelanggan contoh');
    await sleep(600);
    // Dewi Lestari dipilih di keranjang (untuk uji hapus pelanggan yang sedang dipilih)
    await pressExact('Pelanggan: Tanpa nama');
    await sleep(700);
    await pressExact('Dewi Lestari');
    await sleep(700);

    // [Ubah data pelanggan] di sheet → Kelola Pelanggan
    await pressExact('Pelanggan: Dewi Lestari');
    await sleep(700);
    ok(`${tag} sheet: [Ubah data pelanggan] tampil`, await pressExact('Ubah data pelanggan', true));
    await sleep(1300);
    ok(`${tag} → halaman Kelola Pelanggan, 8 pelanggan urut nama`, page.url().endsWith('/t20') && (await rows()).length === 8 && (await rows())[0].startsWith('Ahmad Fauzi'), (await rows()).join(' | '));
    ok(`${tag} 8 pelanggan → tanpa kolom cari`, !(await has('Cari nama pelanggan')) && !(await page.evaluate(() => !!document.querySelector('input[aria-label="Cari nama pelanggan"]'))));
    await layout(`${tag} kelola pelanggan`);
    if (w === 393) await page.screenshot({ path: `shots/t20-${mode}.png` });

    // Ubah: nama ganda dijelaskan; nama + No. HP baru tersimpan
    await pressStarts('Budi Rahman, ');
    await sleep(600);
    await pressExact('Ubah Data Pelanggan');
    await sleep(700);
    ok(`${tag} dialog Ubah berisi data lama`, (await has('Ubah Data Pelanggan')) && (await page.evaluate(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Nama Pelanggan')?.value)) === 'Budi Rahman');
    await type('Nama Pelanggan', 'budi santoso');
    ok(`${tag} ubah ke nama yang sudah ada → pesan nama ganda`, await has('sudah tersedia'));
    await type('Nama Pelanggan', 'budi rahmat');
    await type('No. HP (tidak wajib)', '0813 1111 2222');
    await pressExact('Simpan', true);
    await sleep(800);
    const r = await rows();
    ok(`${tag} tersimpan: "Budi Rahmat, 0813 1111 2222" + pesan`, r.includes('Budi Rahmat, 0813 1111 2222') && !r.some((l) => l.startsWith('Budi Rahman,')) && (await has('Data Budi Rahmat disimpan')), r.join(' | '));
    // Ubah tanpa perubahan → dijelaskan
    await pressStarts('Budi Rahmat, ');
    await sleep(600);
    await pressExact('Ubah Data Pelanggan');
    await sleep(700);
    await pressExact('Simpan', true);
    await sleep(600);
    ok(`${tag} [Simpan] tanpa perubahan → "Data pelanggan tidak berubah."`, await has('Data pelanggan tidak berubah.'));

    // Hapus pelanggan yang sedang dipilih di keranjang → dijelaskan, keranjang kembali Tanpa nama
    await pressStarts('Dewi Lestari, ');
    await sleep(600);
    await pressExact('Hapus Pelanggan');
    await sleep(600);
    ok(`${tag} dialog hapus menyebut keranjang`, (await has('Hapus Pelanggan?')) && (await has('sedang dipilih di keranjang')));
    await layout(`${tag} dialog hapus pelanggan`);
    await pressExact('Hapus', true);
    await sleep(800);
    ok(`${tag} dihapus (arsip) + pesan, keranjang tanpa pelanggan`, !(await rows()).some((l) => l.startsWith('Dewi Lestari')) && (await has('Pelanggan Dewi Lestari dihapus.')) && !('customerId' in (await draft())) && (await customers()).some((c) => c.name === 'Dewi Lestari' && c.archivedAt));

    // Tambah lewat FAB: nama yang sudah dihapus boleh dipakai lagi; 9 pelanggan → kolom cari muncul
    await pressExact('Tambah Pelanggan', true);
    await sleep(700);
    await type('Nama Pelanggan', 'Dewi Lestari');
    ok(`${tag} nama pelanggan yang dihapus boleh dipakai lagi`, !(await has('sudah tersedia')));
    await type('Nama Pelanggan', 'Joko Susilo');
    await pressExact('Simpan Pelanggan', true);
    await sleep(800);
    await pressExact('Tambah Pelanggan', true);
    await sleep(700);
    await type('Nama Pelanggan', 'Wati Ningsih');
    await pressExact('Simpan Pelanggan', true);
    await sleep(800);
    ok(`${tag} 9 pelanggan → kolom cari muncul`, (await rows()).length === 9 && (await page.evaluate(() => !!document.querySelector('input[aria-label="Cari nama pelanggan"]'))));
    await type('Cari nama pelanggan', 'budi');
    ok(`${tag} cari "budi" → 3`, (await rows()).length === 3, (await rows()).join(' | '));

    // Kembali ke Keranjang: Tanpa nama; daftar di sheet sudah memakai data terbaru
    await pressExact('Kembali');
    await sleep(1200);
    const field = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Pelanggan: "]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label'));
    ok(`${tag} ← → Keranjang, pelanggan Tanpa nama`, page.url().endsWith('/t05') && field === 'Pelanggan: Tanpa nama', field);
    await pressExact('Pelanggan: Tanpa nama');
    await sleep(700);
    const sheet = await page.evaluate(() => [...document.querySelectorAll('[role=radiogroup][aria-label="Pilih Pelanggan"] [role=radio]')].map((e) => e.getAttribute('aria-label')));
    ok(`${tag} sheet memakai data terbaru`, sheet.includes('Budi Rahmat') && !sheet.includes('Dewi Lestari') && sheet.includes('Joko Susilo'), sheet.join(' | '));

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);

    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
