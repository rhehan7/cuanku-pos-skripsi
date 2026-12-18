// Uji alur T-06 Pilih Pelanggan (dari Keranjang), 2 ukuran × 2 mode (argumen `one` = 393 saja).
// Data sendiri: produk contoh + keranjang ditulis ke draf + pelanggan contoh lewat tombol Pratinjau; dicek lewat jumlah
// hasil dan isi draf, bukan angka tetap.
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
    // Peringatan React (mis. tombol di dalam tombol, bug pemilik 08/11/2026) dicatat untuk diperiksa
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
    const visible = (l) => page.evaluate((l) => [...document.querySelectorAll('[aria-label]')].some((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '') === l), l);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('transaksi.keranjang') || '{"items":[]}'));
    // Pilihan pelanggan yang tampil di sheet (label radio) dan yang tercentang
    const LIST = '[role=radiogroup][aria-label="Pilih Pelanggan"]';
    const radios = () => page.evaluate((L) => [...document.querySelectorAll(`${L} [role=radio]`)].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('aria-label')), LIST);
    const checked = () => page.evaluate((L) => [...document.querySelectorAll(`${L} [role=radio][aria-checked=true]`)].map((e) => e.getAttribute('aria-label')), LIST);
    const search = async (value) => {
      const hnd = await page.evaluateHandle(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Cari nama pelanggan'));
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      if (value) await hnd.type(value);
      await sleep(400);
    };
    const sheetOpen = () => has('Pilih Pelanggan');
    const field = () => page.evaluate(() => [...document.querySelectorAll('[aria-label^="Pelanggan: "]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label') ?? null);

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);
    await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products'));
      const id = (n) => ps.find((p) => p.name === n).id;
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Kopi ABC Susu'), qty: 2, mode: 'sisa' }], extraDiscount: 1000, updatedAt: new Date().toISOString() }));
    });
    await open('/t05');
    ok(`${tag} kolom Pelanggan awal "Tanpa nama"`, (await field()) === 'Pelanggan: Tanpa nama');

    // Belum ada pelanggan → sheet menjelaskan apa yang bisa dilakukan
    await pressExact('Pelanggan: Tanpa nama');
    await sleep(700);
    ok(`${tag} sheet terbuka, belum ada pelanggan → dijelaskan`, (await sheetOpen()) && (await has('Belum ada pelanggan. Tekan Tambah Pelanggan')));
    await pressExact('Tutup', true);
    await sleep(500);
    ok(`${tag} [Tutup] → sheet tertutup`, !(await sheetOpen()));

    await pressExact('Isi pelanggan contoh');
    await sleep(600);
    ok(`${tag} pelanggan contoh ditambahkan`, await has('8 pelanggan contoh ditambahkan.'));

    await pressExact('Pelanggan: Tanpa nama');
    await sleep(700);
    const all = await radios();
    ok(`${tag} 8 pelanggan urut nama`, all.length === 8 && all[0] === 'Ahmad Fauzi' && all.join() === [...all].sort().join(), all.join(' | '));
    const foot = await page.evaluate(() => {
      const a = [...document.querySelectorAll('[aria-label="Tanpa nama"]')].at(-1)?.getBoundingClientRect();
      const b = [...document.querySelectorAll('[aria-label="Tambah Pelanggan"]')].at(-1)?.getBoundingClientRect();
      return a && b ? Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1 && a.right <= b.left : false;
    });
    ok(`${tag} [Tanpa nama] kiri, [Tambah Pelanggan] kanan, sama tinggi`, foot);
    // [Tutup] sejajar tepi isi 16 dp (Log Q-123): Klasik bingkainya, Modern gambar ✕ (kotak ikon − 4 dp)
    const closeEdge = await page.evaluate((klasik) => {
      const btn = [...document.querySelectorAll('[aria-label="Tutup"]')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width).at(-1);
      const r = klasik ? btn?.getBoundingClientRect() : btn?.querySelector('*:not(:has(*))')?.getBoundingClientRect();
      return r ? Math.round(klasik ? r.right : r.right - 4) : null;
    }, mode === 'klasik');
    ok(`${tag} [Tutup] sejajar tepi isi`, closeEdge === w - 16, String(closeEdge));
    await layout(`${tag} sheet pelanggan`);
    if (w === 393) await page.screenshot({ path: `shots/t06-${mode}.png` });

    // Cari: langsung menyaring, tanpa membedakan huruf besar/kecil
    await search('BUDI');
    ok(`${tag} cari "BUDI" → 3 Budi`, (await radios()).length === 3 && (await radios()).every((n) => n.startsWith('Budi')), (await radios()).join(' | '));
    await search('joko');
    ok(`${tag} cari "joko" → tidak ditemukan + kedua tombol tetap ada`, (await has('Pelanggan tidak ditemukan')) && (await visible('Tanpa nama')) && (await visible('Tambah Pelanggan')));
    if (w === 393) await page.screenshot({ path: `shots/t06-${mode}-kosong.png` });
    await pressExact('Hapus ketikan pencarian');
    await sleep(400);

    // Pilih → sheet tertutup, kolom terisi, draf menyimpan ID (diskon tetap)
    await pressExact('Budi Rahman');
    await sleep(700);
    let d = await draft();
    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    ok(`${tag} pilih Budi Rahman → kolom terisi, draf menyimpan ID, diskon tetap`, !(await sheetOpen()) && (await field()) === 'Pelanggan: Budi Rahman' && typeof d.customerId === 'string' && d.extraDiscount === 1000);
    await pressExact('Pelanggan: Budi Rahman');
    await sleep(700);
    ok(`${tag} dibuka lagi → Budi Rahman tercentang, ketikan lama bersih`, (await checked()).join() === 'Budi Rahman' && (await radios()).length === 8);
    await pressExact('Tanpa nama', true);
    await sleep(700);
    ok(`${tag} [Tanpa nama] → kolom kosong lagi, draf tanpa pelanggan`, (await field()) === 'Pelanggan: Tanpa nama' && !('customerId' in (await draft())));

    // ✕ di kolom hanya Modern (Log Q-113 b)
    await pressExact('Pelanggan: Tanpa nama');
    await sleep(700);
    await pressExact('Siti Aminah');
    await sleep(700);
    if (mode === 'modern') {
      await pressExact('Kosongkan pelanggan');
      await sleep(500);
      ok(`${tag} ✕ → Tanpa nama`, (await field()) === 'Pelanggan: Tanpa nama' && !('customerId' in (await draft())));
    } else {
      ok(`${tag} Klasik tanpa ✕ di kolom`, !(await visible('Kosongkan pelanggan')) && (await field()) === 'Pelanggan: Siti Aminah');
    }

    // Pilihan tetap setelah halaman dibuka ulang (draf)
    await pressExact((await field()) ?? '');
    await sleep(700);
    await pressExact('Dewi Lestari');
    await sleep(700);
    await open('/t05');
    ok(`${tag} dibuka ulang → Dewi Lestari tetap terpilih`, (await field()) === 'Pelanggan: Dewi Lestari');

    // [Tambah Pelanggan] → sheet tertutup + dijelaskan (dialog dibuat di T-07)
    await pressExact('Pelanggan: Dewi Lestari');
    await sleep(700);
    await pressExact('Tambah Pelanggan', true);
    await sleep(600);
    // Dialog Tambah Pelanggan (T-07, uji lengkapnya di t07-check.mjs): [Batal] → kembali ke sheet
    ok(`${tag} [Tambah Pelanggan] → dialog Tambah Pelanggan`, !(await sheetOpen()) && (await has('Nama Pelanggan')));
    await pressExact('Batal', true);
    await sleep(700);
    ok(`${tag} [Batal] → kembali ke Pilih Pelanggan`, await sheetOpen());
    await pressExact('Tutup', true);
    await sleep(500);

    // Diskon diisi di sheet tersendiri (Log Q-115): pelanggan terpilih tidak berubah
    await pressExact('Ubah diskon');
    await sleep(700);
    await pressExact('Simpan Diskon', true);
    await sleep(600);
    ok(`${tag} diskon disimpan → Dewi Lestari tetap`, (await field()) === 'Pelanggan: Dewi Lestari' && typeof (await draft()).customerId === 'string');

    // Tautan Pratinjau: sheet langsung terbuka
    await open('/t05?pelanggan=1');
    ok(`${tag} /t05?pelanggan=1 → sheet langsung terbuka`, (await sheetOpen()) && (await radios()).length === 8);

    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
