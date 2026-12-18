// Uji alur T-05 Keranjang + Diskon tambahan (bottom sheet, Log Q-115; dari bar keranjang T-01), 2 ukuran × 2 mode (argumen `one` = 393 saja).
// Data sendiri: 13 produk contoh + isi keranjang ditulis langsung ke draf; angka dicek lewat hubungan antarbaris
// (Subtotal = jumlah harga baris, Total = Subtotal − diskon), bukan angka tetap, supaya tidak bergantung data contoh.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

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
    // Tekan elemen terlihat yang label aksesibilitasnya persis `l` (bila `last`: yang terakhir, mis. tombol keypad)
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
    const visible = (l) => page.evaluate((l) => [...document.querySelectorAll('[aria-label]')].some((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '') === l), l);
    const keys = async (...ks) => {
      for (const k of ks) {
        await pressExact(k, true);
        await sleep(90);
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
    const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('transaksi.keranjang') || '{"items":[]}'));
    // Angka panel: nilai di kanan baris berlabel `label`
    const panel = (label) =>
      page.evaluate((label) => {
        const l = [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent === label && e.getClientRects().length);
        const row = l?.parentElement;
        return row ? row.innerText.replace(label, '').trim() : null;
      }, label);
    // Harga akhir setiap baris barang (teks berlabel "Harga Rp…")
    const rowFinals = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[aria-label^="Harga Rp"]')]
          .filter((e) => e.getClientRects().length)
          .map((e) => e.getAttribute('aria-label').replace('Harga ', '')),
      );
    // Sheet Diskon tambahan (Log Q-115): terbuka = tombol [Simpan Diskon] terlihat
    const sheetOpen = () => visible('Simpan Diskon');
    // Angka Total di sheet (baris "Total" terakhir di halaman = di dalam sheet, karena sheet digambar paling akhir)
    const sheetTotal = () =>
      page.evaluate(() => {
        const l = [...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && e.textContent === 'Total' && e.getClientRects().length).at(-1);
        return l?.parentElement ? Number(l.parentElement.innerText.replace(/[^0-9]/g, '')) : null;
      });
    // Seluruh sheet muat di layar: judul tidak keluar atas, [Simpan Diskon] tidak keluar bawah
    const sheetFits = () =>
      page.evaluate(() => {
        // Judul sheet = teks "Diskon tambahan" terakhir (baris panel Keranjang bertulisan sama ada lebih dulu di halaman)
        const title = [...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && e.textContent === 'Diskon tambahan' && e.getClientRects().length).at(-1);
        const save = [...document.querySelectorAll('[aria-label="Simpan Diskon"]')].at(-1);
        if (!title || !save) return false;
        return title.getBoundingClientRect().top >= 0 && save.getBoundingClientRect().bottom <= window.innerHeight + 1;
      });
    const ubahDiskon = () => page.evaluate(() => [...document.querySelectorAll('[aria-label="Ubah diskon"]')].filter((e) => e.getClientRects().length).at(-1)?.click());

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);
    // Isi keranjang: Kopi 13 pcs (cara hitung bukan bawaan), Telur 600 g dengan harga sendiri lebih murah, Teh Botol 2 pcs
    await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products'));
      const id = (n) => ps.find((p) => p.name === n).id;
      const cart = {
        items: [
          { productId: id('Kopi ABC Susu'), qty: 13, mode: 'semua' },
          { productId: id('Telur Ayam'), qty: 600, mode: 'sisa', customPrice: 15000 },
          { productId: id('Teh Botol 450 ml'), qty: 2, mode: 'sisa' },
        ],
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem('transaksi.keranjang', JSON.stringify(cart));
    });
    await open('/u01');
    await pressExact('Catat Transaksi');
    await sleep(1300);
    const barTotal = rp((await text()).match(/3 item\s+·\s+Total (Rp[\d.]+)/)?.[1] ?? '');
    await pressExact('Lihat Keranjang');
    await sleep(1300);
    ok(`${tag} [Lihat Keranjang] → Keranjang`, page.url().endsWith('/t05') && (await has('Kopi ABC Susu')) && (await has('Telur Ayam')) && (await has('Teh Botol 450 ml')));
    ok(`${tag} label cara hitung bukan bawaan`, await has('✓ grosir untuk semua'));
    const strike = await page.evaluate(() => [...document.querySelectorAll('div')].some((e) => e.children.length === 0 && getComputedStyle(e).textDecorationLine.includes('line-through') && e.textContent.startsWith('Rp')));
    ok(`${tag} harga sendiri lebih murah → harga awal dicoret`, strike && (await has('Rp15.000')));
    const finals = (await rowFinals()).map(rp);
    const sub = rp(await panel('Subtotal'));
    const total = rp(await panel('Total'));
    ok(`${tag} Subtotal = jumlah harga baris, Total = Subtotal (tanpa diskon)`, finals.length === 3 && finals.reduce((a, b) => a + b, 0) === sub && total === sub, `${finals} → ${sub} / ${total}`);
    ok(`${tag} Total bar Catat Transaksi = Total Keranjang`, barTotal === total, `${barTotal} vs ${total}`);
    // Klasik: [Hapus] di atas [Ubah] satu kolom, lebar sama, berjarak ≥ 8 dp (Log Q-110 b, c). Modern: ikon datar [Hapus]
    // di atas harga dan [Ubah] di bawah harga, satu kolom di kanan; harga berakhir di depan kolom itu (Log Q-110 a, Q-111 a). Bidang tekan ≥ 48 dp
    const cols = await page.evaluate(
      (klasik) =>
        ['Kopi ABC Susu', 'Telur Ayam', 'Teh Botol 450 ml'].map((n) => {
          const u = document.querySelector(`[aria-label="Ubah ${n}"]`)?.getBoundingClientRect();
          const h = document.querySelector(`[aria-label="Hapus ${n}"]`)?.getBoundingClientRect();
          if (!u || !h || Math.min(u.height, h.height) < 48) return false;
          if (klasik) return Math.abs(u.left - h.left) < 1 && Math.abs(u.width - h.width) < 1 && h.bottom + 8 <= u.top;
          const price = [...document.querySelectorAll('[aria-label^="Harga Rp"]')].map((e) => e.getBoundingClientRect()).find((r) => r.top > h.top && r.bottom < u.bottom);
          // Harga berakhir di depan kolom ikon (ikon 24 dp di tengah bidang tekan 48 dp → mulai 12 dp dari tepi kiri bidang)
          return !!price && h.top < price.top && price.bottom < u.bottom && Math.abs(u.right - h.right) < 1 && price.right <= h.left + 12;
        }),
      mode === 'klasik',
    );
    ok(`${tag} tiap baris: tombol [Ubah] [Hapus] di tempatnya`, cols.every(Boolean), JSON.stringify(cols));
    if (mode === 'modern') {
      // Penjajaran yang terlihat (Log Q-119): gambar ← di 16 dp (kotak ikon 24 dp mulai 12, gambarnya 4 dp ke dalam), gambar
      // tong sampah baris berakhir di tepi kanan isi = ujung tulisan [Kosongkan], garis dasar [Kosongkan] = garis dasar judul
      const al = await page.evaluate(() => {
        const baseline = (el) => { const m = document.createElement('span'); m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; el.prepend(m); const y = m.getBoundingClientRect().top; m.remove(); return y; };
        const leaf = (t) => [...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.replace(/⁠/g, '') === t && e.getClientRects().length);
        // Tombol yang terlihat (halaman di bawahnya di tumpukan juga punya tombol Kembali)
        const glyph = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width).at(-1)?.querySelector('*:not(:has(*))')?.getBoundingClientRect();
        const back = glyph('[aria-label="Kembali"]');
        const trash = glyph('[aria-label^="Hapus "]');
        const kos = leaf('Kosongkan');
        return { back: back && Math.round(back.left + 4), trash: trash && Math.round(trash.right - 4), kos: kos && Math.round(kos.getBoundingClientRect().right), base: kos && Math.abs(baseline(leaf('Keranjang')) - baseline(kos)), edge: window.innerWidth - 16 };
      });
      ok(`${tag} ← , tong sampah, [Kosongkan] sejajar tepi isi; [Kosongkan] segaris judul`, al.back === 16 && al.trash === al.edge && al.kos === al.edge && al.base <= 1, JSON.stringify(al));
    }
    ok(`${tag} Pelanggan "Tanpa nama" + [Lanjut Bayar]`, (await has('Tanpa nama')) && (await visible('Lanjut Bayar')));
    await layout(`${tag} keranjang`);
    if (w === 393) await page.screenshot({ path: `shots/t05-${mode}.png` });

    // Diskon tambahan di bottom sheet (Log Q-115): Total di sheet berubah saat diketik; [Tutup] = batal tanpa perubahan
    await pressExact('Tambah Diskon');
    await sleep(700);
    ok(`${tag} [Tambah Diskon] → sheet Diskon tambahan terbuka`, (await sheetOpen()) && (await has('Jumlah diskon')));
    await keys('2', '0', '0', '0');
    ok(`${tag} Total di sheet berubah langsung saat diketik`, (await sheetTotal()) === sub - 2000, String(await sheetTotal()));
    ok(`${tag} sheet muat di layar`, await sheetFits());
    // Layar lebih pendek (HP pemilik lewat browser, ±690 dp)
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    ok(`${tag} tinggi 690: sheet muat di layar`, await sheetFits());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    await layout(`${tag} sheet diskon`);
    if (w === 393) await page.screenshot({ path: `shots/t05-${mode}-diskon.png` });
    await pressExact('Tutup', true);
    await sleep(600);
    ok(`${tag} [Tutup] → batal, diskon tidak dipakai`, !(await sheetOpen()) && (await visible('Tambah Diskon')) && !('extraDiscount' in (await draft())));

    // [Simpan Diskon] → dipakai + dijelaskan
    await pressExact('Tambah Diskon');
    await sleep(700);
    await keys('2', '0', '0', '0');
    await pressExact('Simpan Diskon', true);
    await sleep(700);
    ok(`${tag} [Simpan Diskon] → "−Rp2.000" + pesan + draf`, !(await sheetOpen()) && (await has('−Rp2.000')) && (await has('Diskon Rp2.000 dipakai.')) && (await draft()).extraDiscount === 2000);
    ok(`${tag} Total panel = Subtotal − diskon`, rp(await panel('Total')) === sub - 2000, await panel('Total'));

    // Diskon tersimpan di draf: bar Catat Transaksi ikut memakai Total setelah diskon
    await pressExact('Kembali');
    await sleep(1200);
    ok(`${tag} bar Catat Transaksi = Total setelah diskon`, (await has(`Total Rp${(sub - 2000).toLocaleString('id-ID')}`)), (await text()).match(/Total Rp[\d.]+/)?.[0]);
    await pressExact('Lihat Keranjang');
    await sleep(1300);

    // Diskon tidak kurang dari Subtotal: pesan merah, [Simpan Diskon] tidak menyimpan; [Tutup] → tetap Rp2.000
    await ubahDiskon();
    await sleep(700);
    // Tanpa tombol ✕ / [Hapus] tambahan di kolom: mengosongkan lewat [Kosongkan] keypad (Log Q-117)
    const clearPos = !(await visible('Kosongkan jumlah diskon'));
    ok(`${tag} [Ubah] → sheet berisi diskon lama, tanpa tombol kosongkan tambahan`, (await sheetOpen()) && clearPos && (await has('2.000')));
    await keys('9', '9', '9', 'tiga nol', 'tiga nol');
    ok(`${tag} diskon > Subtotal → pesan saat diketik`, await has('Diskon tambahan harus kurang dari Subtotal'));
    await pressExact('Simpan Diskon', true);
    await sleep(500);
    ok(`${tag} [Simpan Diskon] dengan diskon > Subtotal → tidak disimpan, sheet tetap`, (await sheetOpen()) && (await draft()).extraDiscount === 2000);
    await keys('Kosongkan', ...String(sub).split(''));
    ok(`${tag} diskon = Subtotal → pesan saat diketik (Log Q-107 b)`, await has('Diskon tambahan harus kurang dari Subtotal'));
    await pressExact('Tutup', true);
    await sleep(600);
    ok(`${tag} [Tutup] → diskon tetap Rp2.000`, !(await sheetOpen()) && (await draft()).extraDiscount === 2000 && (await has('−Rp2.000')));

    // Diskon besar (lebih dari separuh Subtotal) → konfirmasi sebelum bayar; [Periksa lagi] membuka sheet Diskon
    await ubahDiskon();
    await sleep(700);
    const big = String(Math.floor(sub * 0.6));
    await keys('Kosongkan', ...big.split(''));
    await pressExact('Simpan Diskon', true);
    await sleep(600);
    await pressExact('Lanjut Bayar');
    await sleep(600);
    ok(`${tag} diskon > separuh Subtotal → "Diskon tambahan besar"`, (await has('Diskon tambahan besar')) && (await has('lebih dari separuh Subtotal')));
    await layout(`${tag} dialog diskon besar`);
    await pressExact('Periksa lagi');
    await sleep(700);
    ok(`${tag} [Periksa lagi] → sheet Diskon terbuka`, await sheetOpen());
    await keys('Kosongkan', '1', '0', '0', '0');
    await pressExact('Simpan Diskon', true);
    await sleep(600);
    await pressExact('Lanjut Bayar');
    await sleep(500);
    ok(`${tag} diskon wajar → lanjut ke Pembayaran (T-08)`, page.url().includes('/t08') && !(await has('Diskon tambahan besar')));
    await pressExact('Kembali');
    await sleep(1200);

    // [Kosongkan] keypad lalu [Simpan Diskon] = diskon dihapus
    await ubahDiskon();
    await sleep(700);
    await pressExact('Kosongkan', true);
    await sleep(300);
    ok(`${tag} dikosongkan → Total di sheet = Subtotal`, (await sheetTotal()) === sub);
    await pressExact('Simpan Diskon', true);
    await sleep(600);
    ok(`${tag} dikosongkan + [Simpan Diskon] → diskon dihapus + pesan`, !(await sheetOpen()) && (await visible('Tambah Diskon')) && (await has('Diskon dihapus.')) && !('extraDiscount' in (await draft())));

    // [Ubah] → Isi Jumlah mode ubah; ← kembali ke Keranjang
    await pressExact('Ubah Kopi ABC Susu');
    await sleep(1300);
    ok(`${tag} [Ubah] → Isi Jumlah mode ubah`, page.url().includes('/t03') && page.url().includes('ubah=1') && (await has('Ubah Item')));
    await pressExact('Kembali');
    await sleep(1200);
    ok(`${tag} ← dari Isi Jumlah → kembali ke Keranjang`, page.url().endsWith('/t05'));

    // [Hapus] di baris: tanpa konfirmasi
    await pressExact('Hapus Teh Botol 450 ml');
    await sleep(800);
    ok(`${tag} [Hapus] → barang keluar + pesan`, page.url().endsWith('/t05') && (await rowFinals()).length === 2 && (await has('Teh Botol 450 ml dihapus dari keranjang.')) && (await draft()).items.length === 2);

    // Stok berkurang setelah barang masuk keranjang → baris merah; [Lanjut Bayar] ditolak dengan penjelasan
    await page.evaluate(() => {
      const c = JSON.parse(localStorage.getItem('transaksi.keranjang'));
      c.items[0].qty = 9999;
      localStorage.setItem('transaksi.keranjang', JSON.stringify(c));
    });
    await open('/t05');
    ok(`${tag} jumlah melebihi stok → tulisan merah`, await has('Stok sekarang tinggal'));
    await pressExact('Lanjut Bayar');
    await sleep(500);
    ok(`${tag} [Lanjut Bayar] dengan stok kurang → dijelaskan`, await has('Ada barang yang jumlahnya melebihi stok'));

    // [Kosongkan] → konfirmasi → keranjang kosong, kembali ke Catat Transaksi
    await open('/u01');
    await pressExact('Catat Transaksi');
    await sleep(1300);
    await pressExact('Lihat Keranjang');
    await sleep(1300);
    await pressExact('Kosongkan keranjang');
    await sleep(600);
    ok(`${tag} [Kosongkan] → dialog konfirmasi`, await has('Kosongkan keranjang?'));
    await layout(`${tag} dialog kosongkan`);
    await pressExact('Kosongkan', true);
    await sleep(1300);
    ok(`${tag} dikosongkan → kembali ke Catat Transaksi, keranjang kosong`, page.url().endsWith('/t01') && (await draft()).items.length === 0 && (await has('Keranjang dikosongkan.')));

    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
