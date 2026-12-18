// Uji alur T-07 Tambah Pelanggan (dari Pilih Pelanggan di Keranjang), 2 ukuran × 2 mode (argumen `one` = 393 saja).
// Data sendiri: produk contoh + keranjang + pelanggan contoh; dicek lewat isi draf dan data pelanggan, bukan angka tetap.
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
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '') === l);
          const e = last ? all.at(-1) : all[0];
          e?.click();
          return !!e;
        },
        l,
        last,
      );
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
    const field = () => page.evaluate(() => [...document.querySelectorAll('[aria-label^="Pelanggan: "]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label') ?? null);
    const inputValue = (label) => page.evaluate((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l)?.value ?? null, label);
    const type = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      if (value) await hnd.type(value);
      await sleep(300);
    };
    const dialogOpen = () => has('Simpan Pelanggan');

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
    await open('/t05');
    await pressExact('Isi pelanggan contoh');
    await sleep(600);
    const before = (await customers()).length;

    // Cari "joko" → tidak ada → [Tambah Pelanggan]: ketikannya langsung terisi di Nama
    await pressExact('Pelanggan: Tanpa nama');
    await sleep(700);
    const search = await page.evaluateHandle(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Cari nama pelanggan'));
    await search.type('joko');
    await sleep(400);
    await pressExact('Tambah Pelanggan', true);
    await sleep(700);
    ok(`${tag} [Tambah Pelanggan] → dialog, ketikan "joko" terisi di Nama`, (await dialogOpen()) && (await inputValue('Nama Pelanggan')) === 'joko');
    // Modern: keterangan kolom tampil saat kolom aktif (Log Q-257 b)
    await page.evaluate((l) => [...document.querySelectorAll('input')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l))?.focus(), 'No. HP');
    await sleep(300);
    ok(`${tag} keterangan No. HP menjelaskan kegunaannya`, await has('Minta izin pelanggan dulu. Nomor hanya tersimpan di HP ini, untuk kirim pesan WhatsApp.'));
    // Keyboard terbuka di HP kecil = tinggi layar menyusut (±420 dp): isi dialog tetap utuh, tidak terpotong (Log Q-125)
    await page.setViewport({ width: w, height: 420, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    const cut = await page.evaluate(() => {
      const hint = [...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.startsWith('Minta izin pelanggan dulu'));
      let sc = hint;
      while (sc && !['auto', 'scroll'].includes(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
      return hint && sc ? Math.round(hint.getBoundingClientRect().bottom - sc.getBoundingClientRect().bottom) : 999;
    });
    ok(`${tag} tinggi 420 (keyboard terbuka): keterangan No. HP tidak terpotong`, cut <= 0, String(cut));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    await layout(`${tag} dialog tambah pelanggan`);
    if (w === 393) await page.screenshot({ path: `shots/t07-${mode}.png` });

    // Nama kosong → pesan setelah [Simpan]
    await type('Nama Pelanggan', '');
    ok(`${tag} nama kosong belum dimarahi sebelum [Simpan]`, !(await has('Isi nama pelanggan.')));
    await pressExact('Simpan Pelanggan', true);
    await sleep(400);
    ok(`${tag} [Simpan] nama kosong → "Isi nama pelanggan." + tidak tersimpan`, (await has('Isi nama pelanggan.')) && (await dialogOpen()) && (await customers()).length === before);

    // Nama ganda → pesan langsung saat diketik, tanpa dialog kedua (Log Q-121)
    await type('Nama Pelanggan', 'budi santoso');
    ok(`${tag} nama ganda → pesan langsung di bawah kolom`, (await has('Pelanggan dengan nama tersebut sudah tersedia')) && (await has('Budi Santoso (RT 03)')));
    if (w === 393) await page.screenshot({ path: `shots/t07-${mode}-ganda.png` });

    // No. HP tidak sah → ditolak saat [Simpan]
    await type('Nama Pelanggan', 'joko susilo');
    ok(`${tag} nama baru → pesan nama ganda hilang`, !(await has('sudah tersedia')));
    await type('No. HP (tidak wajib)', '0812');
    await pressExact('Simpan Pelanggan', true);
    await sleep(400);
    ok(`${tag} No. HP tidak sah → pesan + tidak tersimpan`, (await has('No. HP diawali 08')) && (await customers()).length === before);

    // Sah: +62 dirapikan ke 08; nama distandarkan; langsung terpilih di Keranjang
    await type('No. HP (tidak wajib)', '+62 812 3456 7890');
    await pressExact('Simpan Pelanggan', true);
    await sleep(800);
    const saved = (await customers()).find((c) => c.name === 'Joko Susilo');
    const d = await draft();
    ok(`${tag} tersimpan: "Joko Susilo", No. HP 081234567890`, !!saved && saved.phone === '081234567890', JSON.stringify(saved));
    ok(`${tag} langsung terpilih + pesan`, !(await dialogOpen()) && (await field()) === 'Pelanggan: Joko Susilo' && d.customerId === saved?.id && (await has('Joko Susilo ditambahkan dan dipilih.')));

    // Pelanggan baru ada di daftar dan tercentang
    await pressExact('Pelanggan: Joko Susilo');
    await sleep(700);
    const checked = await page.evaluate(() => [...document.querySelectorAll('[role=radiogroup][aria-label="Pilih Pelanggan"] [role=radio][aria-checked=true]')].map((e) => e.getAttribute('aria-label')));
    ok(`${tag} Joko Susilo di daftar, tercentang`, checked.join() === 'Joko Susilo');

    // [Batal] di dialog → kembali ke Pilih Pelanggan, tanpa pelanggan baru
    await pressExact('Tambah Pelanggan', true);
    await sleep(700);
    await type('Nama Pelanggan', 'Sari');
    await pressExact('Batal', true);
    await sleep(700);
    ok(`${tag} [Batal] → kembali ke Pilih Pelanggan, tidak tersimpan`, (await has('Pilih Pelanggan')) && !(await dialogOpen()) && !(await customers()).some((c) => c.name === 'Sari'));
    await pressExact('Tutup', true);
    await sleep(400);

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);

    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
