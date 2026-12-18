// Uji alur T-08 Pembayaran (Tunai), 2 ukuran × 2 mode (argumen `one` = 393 saja), plus tinggi pendek 690.
// Data sendiri: produk contoh + keranjang ditulis ke draf; angka dicek lewat hubungan (Kembalian = Uang − Total), bukan
// angka tetap.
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
    // Angka di kanan baris berlabel `label` (Total / Masih kurang / Kembalian)
    const rowValue = (label) =>
      page.evaluate((label) => {
        const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === label && e.getClientRects().length).at(-1);
        return l?.parentElement ? l.parentElement.innerText.replace(label, '').trim() : null;
      }, label);
    // Elemen berlabel `label` utuh di atas keypad (keypad tertutup = di dalam layar)
    const fullyVisible = (label) =>
      page.evaluate((label) => {
        const el = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === label && e.getClientRects().length).at(-1);
        if (!el) return false;
        let dock = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
        while (dock && getComputedStyle(dock).position !== 'absolute') dock = dock.parentElement;
        const open = dock && Number(getComputedStyle(dock).opacity) > 0.5 && dock.getBoundingClientRect().top < window.innerHeight - 10;
        const limit = open ? dock.getBoundingClientRect().top : window.innerHeight;
        const r = el.parentElement.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= limit + 1;
      }, label);

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);
    await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products'));
      const id = (n) => ps.find((p) => p.name === n).id;
      localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Kopi ABC Susu'), qty: 13, mode: 'sisa' }, { productId: id('Teh Botol 450 ml'), qty: 2, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
    });
    // Dari Keranjang: [Lanjut Bayar] → Pembayaran, Total sama dengan Keranjang
    await open('/u01');
    await pressExact('Catat Transaksi');
    await sleep(1300);
    await pressExact('Lihat Keranjang');
    await sleep(1300);
    // Pelanggan contoh untuk uji Hutang (keranjang tetap Tanpa nama)
    await pressExact('Isi pelanggan contoh');
    await sleep(600);
    const cartTotal = await page.evaluate(() => {
      const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === 'Total' && e.getClientRects().length).at(-1);
      return l?.parentElement?.innerText ?? '';
    });
    await pressExact('Lanjut Bayar');
    await sleep(1300);
    const total = rp(await rowValue('Total'));
    ok(`${tag} [Lanjut Bayar] → Pembayaran, Total = Total Keranjang`, page.url().endsWith('/t08') && total > 0 && rp(cartTotal) === total, `${cartTotal} vs ${total}`);

    // Dibuka tanpa keypad; "Masih kurang" = Total; [Simpan] nonaktif; tanpa pesan merah sebelum diisi
    ok(`${tag} awal: keypad tertutup, semua isi + [Simpan Transaksi] terlihat`, (await fullyVisible('Masih kurang')) && (await fullyVisible('Simpan Transaksi')));
    ok(`${tag} awal: "Masih kurang" = Total, tanpa pesan di bawah kolom`, rp(await rowValue('Masih kurang')) === total && !(await has('belum cukup')));
    // Masih kurang merah, Kembalian hitam (pemilik 08/11/2026)
    const rowColor = (label) =>
      page.evaluate((label) => {
        const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === label && e.getClientRects().length).at(-1);
        return l ? getComputedStyle(l).color : null;
      }, label);
    ok(`${tag} "Masih kurang" merah`, (await rowColor('Masih kurang')) === 'rgb(179, 18, 61)', await rowColor('Masih kurang'));
    await layout(`${tag} pembayaran awal`);
    if (w === 393) await page.screenshot({ path: `shots/t08-${mode}.png` });
    await pressExact('Simpan Transaksi', true);
    await sleep(400);
    ok(`${tag} [Simpan] saat uang kurang → tidak menyimpan, dijelaskan`, (await has('Uang diterima masih kurang')) && !(await has('Tersimpan TRX')));

    // Tombol cepat: Uang Pas → Kembalian 0, Simpan aktif
    await pressExact('Uang Pas');
    await sleep(400);
    ok(`${tag} [Uang Pas] → Kembalian Rp0 (hitam)`, rp(await rowValue('Kembalian')) === 0 && !(await has('Masih kurang')) && (await rowColor('Kembalian')) !== 'rgb(179, 18, 61)');
    const quick = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Rp"]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('aria-label')));
    ok(`${tag} 2–3 tombol cepat di atas Total (Log Q-137)`, quick.length >= 2 && quick.length <= 3 && quick.every((q) => Number(q.replace(/[^0-9]/g, '')) > total), quick.join(' | '));
    await pressExact(quick[1]);
    await sleep(400);
    ok(`${tag} tombol cepat → Kembalian = nominal − Total`, rp(await rowValue('Kembalian')) === Number(quick[1].replace(/[^0-9]/g, '')) - total);

    // Mengetik: keypad terbuka saat kolom diketuk, menutupi [Simpan]; Uang Diterima dan Kembalian tetap terlihat
    await pressExact(`Uang Diterima: ${quick[1]}`);
    await sleep(800);
    await keys('Kosongkan', '1', '0');
    ok(`${tag} mengetik "10" (digit belum sama dengan Total) → belum ada pesan (Log Q-132)`, !(await has('belum cukup')));
    // Versi utama (Log Q-135, Q-139): saat mengetik tombol cepat menjadi kolom kanan keypad, Total tepat di atas Uang Diterima
    const typingLayout = await page.evaluate(() => {
      const leaf = (t) => [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === t && e.getClientRects().length).at(-1)?.getBoundingClientRect();
      let dock = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
      while (dock && getComputedStyle(dock).position !== 'absolute') dock = dock.parentElement;
      const kt = dock.getBoundingClientRect().top;
      const quick = [...document.querySelectorAll('[aria-label="Uang Pas"]')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      const tot = leaf('Total');
      const uang = leaf('Uang Diterima');
      return { quickInKeypad: quick.length === 1 && quick[0].top >= kt, totalAboveField: !!tot && !!uang && tot.top >= 60 && tot.bottom <= uang.top && tot.bottom <= kt };
    });
    ok(`${tag} mengetik: tombol cepat di kolom kanan keypad`, typingLayout.quickInKeypad, JSON.stringify(typingLayout));
    ok(`${tag} mengetik: Total terlihat tepat di atas Uang Diterima`, typingLayout.totalAboveField);
    ok(`${tag} mengetik: baris Masih kurang terlihat di atas keypad`, await fullyVisible('Masih kurang'));
    await keys('tiga nol');
    ok(`${tag} mengetik "10.000" (digit sama, masih kurang) → pesan merah langsung`, await has('Uang diterima belum cukup.'));
    // Keterangan tampil + layar pendek 690: baris Masih kurang tetap di atas keypad (pemilik 08/11/2026, Log Q-134)
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} tinggi 690 + keterangan: Masih kurang terlihat di atas keypad`, await fullyVisible('Masih kurang'));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    await keys('0', '0');
    ok(`${tag} mengetik: Kembalian terlihat di atas keypad`, (await fullyVisible('Kembalian')) && rp(await rowValue('Kembalian')) === 1000000 - total);
    await layout(`${tag} pembayaran mengetik`);
    if (w === 393) await page.screenshot({ path: `shots/t08-${mode}-ketik.png` });
    // Tinggi pendek (Log Q-125): Kembalian tetap terlihat di atas keypad
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} tinggi 690: Kembalian terlihat di atas keypad`, await fullyVisible('Kembalian'));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    await pressExact('Tutup keypad', true);
    await sleep(600);
    ok(`${tag} [Selesai] → kembalian besar diingatkan tanpa mengulang angka`, (await has('Kembalian sangat besar. Cek angka nolnya.')) && !(await has('Kembalian Rp')));
    await pressExact('Simpan Transaksi', true);
    await sleep(500);
    ok(`${tag} [Simpan] kembalian ≥ Rp100.000 → dialog "Kembalian besar"`, await has('Kembalian besar'));
    await pressExact('Periksa lagi');
    await sleep(400);

    // Ketuk area di luar keypad (mis. baris Total) → keypad tertutup (pemilik 08/11/2026)
    await pressExact('Uang Diterima: Rp1.000.000');
    await sleep(700);
    const keypadOpen = () =>
      page.evaluate(() => {
        let d = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
        while (d && getComputedStyle(d).position !== 'absolute') d = d.parentElement;
        return !!d && Number(getComputedStyle(d).opacity) > 0.5 && d.getBoundingClientRect().top < window.innerHeight - 10;
      });
    const openBefore = await keypadOpen();
    await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === 'Kembalian' && e.getClientRects().length).at(-1)?.click());
    await sleep(700);
    ok(`${tag} ketuk baris Kembalian → keypad tertutup`, openBefore && !(await keypadOpen()));
    // Ketukan sungguhan di ruang kosong tepat di atas keypad (laporan pemilik 08/11/2026, Log Q-136)
    await pressExact('Uang Diterima: Rp1.000.000');
    await sleep(700);
    const above = await page.evaluate(() => {
      let d = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
      while (d && getComputedStyle(d).position !== 'absolute') d = d.parentElement;
      return d ? Math.round(d.getBoundingClientRect().top - 12) : 0;
    });
    await page.mouse.click(Math.round(w / 2), above);
    await sleep(700);
    ok(`${tag} ketuk ruang kosong tepat di atas keypad → keypad tertutup`, !(await keypadOpen()), String(above));

    // Belum cukup setelah selesai mengetik → pesan merah di bawah kolom
    await pressExact('Uang Diterima: Rp1.000.000');
    await sleep(700);
    await keys('Kosongkan', '1', 'tiga nol');
    await pressExact('Tutup keypad', true);
    await sleep(500);
    ok(`${tag} selesai mengetik, belum cukup → pesan merah di bawah kolom`, await has('Uang diterima belum cukup.'));

    // Uang wajar lewat tombol cepat selagi keypad masih terbuka → [Simpan Transaksi] siap (simpan sungguhan diuji di bawah)
    await pressExact('Uang Diterima: Rp1.000');
    await sleep(700);
    await pressExact('Uang Pas');
    await sleep(300);
    ok(`${tag} tombol cepat saat keypad terbuka → terisi + keypad tertutup`, await page.evaluate(() => {
      let d = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
      while (d && getComputedStyle(d).position !== 'absolute') d = d.parentElement;
      return !d || Number(getComputedStyle(d).opacity) < 0.5 || d.getBoundingClientRect().top >= window.innerHeight - 10;
    }));
    ok(`${tag} uang pas → [Simpan Transaksi] aktif`, await page.evaluate(() => [...document.querySelectorAll('[aria-label="Simpan Transaksi"]')].some((e) => e.getClientRects().length && e.getAttribute('aria-disabled') !== 'true')));

    // Cara bayar: QRIS terkunci dengan penjelasan
    await pressExact('QRIS');
    await sleep(400);
    ok(`${tag} QRIS terkunci → dijelaskan`, await has('gambar QRIS toko belum diatur'));

    // Hutang tanpa pelanggan → Pilih Pelanggan langsung terbuka di Pembayaran (Log Q-140)
    await pressExact('Hutang');
    await sleep(800);
    ok(`${tag} Hutang tanpa pelanggan → Pilih Pelanggan terbuka`, (await has('Pilih Pelanggan')) && (await has('Budi Rahman')));
    // Hutang wajib bernama: [Tanpa nama] nonaktif, ditekan → dijelaskan, sheet tetap terbuka (pemilik 23/11/2026). Di web
    // Pressable menimpa aria-disabled dengan prop `disabled` (tombol nonaktif yang menjelaskan alasan tetap bisa ditekan),
    // jadi yang dicek: pesan alasan + sheet tetap terbuka
    await pressExact('Tanpa nama', true);
    await sleep(500);
    ok(`${tag} Hutang: [Tanpa nama] nonaktif, ditekan → dijelaskan, sheet tetap terbuka`, (await has('Hutang harus atas nama pelanggan')) && (await has('Budi Rahman')) && (mode === 'modern' || (await has('Tombol sedang tidak aktif'))));
    await pressExact('Tutup keypad', true);
    await sleep(500);
    ok(`${tag} ditutup tanpa memilih → kolom "Pilih pelanggan", simpan ditolak + dijelaskan`, await (async () => {
      const field = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Pelanggan: "]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label'));
      await pressExact('Simpan sebagai Hutang', true);
      await sleep(400);
      return field === 'Pelanggan: Pilih pelanggan' && (await has('Pilih pelanggan dulu'));
    })());
    await pressExact('Pelanggan: Pilih pelanggan');
    await sleep(800);
    await pressExact('Budi Rahman');
    await sleep(800);
    const fieldNow = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Pelanggan: "]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label'));
    ok(`${tag} pilih Budi Rahman → kolom terisi, tersimpan di draf, Sisa hutang = Total`, fieldNow === 'Pelanggan: Budi Rahman' && typeof (JSON.parse(await page.evaluate(() => localStorage.getItem('transaksi.keranjang'))).customerId) === 'string' && rp(await rowValue('Hutang transaksi ini')) === total);
    await layout(`${tag} pembayaran hutang`);
    if (w === 393) await page.screenshot({ path: `shots/t08-${mode}-hutang.png` });

    // Bayar sebagian: melebihi Total → dijelaskan + simpan ditolak; uang muka sah → Sisa hutang berkurang
    await pressExact('Bayar sebagian (kalau ada): Rp0');
    await sleep(800);
    const digits = String(total).split('');
    await keys(...digits.slice(0, -1));
    await sleep(400);
    const totalTop = () => page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === 'Total' && e.getClientRects().length).at(-1)?.getBoundingClientRect().top);
    const before = await totalTop();
    await keys(digits.at(-1));
    await sleep(700);
    ok(`${tag} Bayar sebagian = Total → "Harus kurang dari Total"`, await has('Harus kurang dari Total. Kalau dibayar penuh, pilih Tunai.'));
    // Keterangan muncul: Total diam, Sisa hutang yang turun dan tetap terlihat di atas keypad (pemilik 08/11/2026, Q-141)
    const after = await totalTop();
    ok(`${tag} keterangan muncul → Total tidak bergeser (${Math.round(before)}→${Math.round(after)}), Sisa hutang terlihat`, Math.abs(after - before) < 2 && (await fullyVisible('Hutang transaksi ini')));
    await keys('Kosongkan', '2', '0', 'tiga nol');
    ok(`${tag} mengetik uang muka: Total tepat di atas kolom, Sisa hutang terlihat di atas keypad`, (await fullyVisible('Total')) && (await fullyVisible('Hutang transaksi ini')) && rp(await rowValue('Hutang transaksi ini')) === total - 20000);
    if (w === 393) await page.screenshot({ path: `shots/t08-${mode}-hutang-ketik.png` });
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} tinggi 690: Total dan Sisa hutang terlihat di atas keypad`, (await fullyVisible('Total')) && (await fullyVisible('Hutang transaksi ini')));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    await pressExact('Tutup keypad', true);
    await sleep(500);
    ok(`${tag} ada uang muka → "Dibayar dengan [Tunai | QRIS]"`, await has('Dibayar dengan'));
    // [Simpan sebagai Hutang] → konfirmasi nama + sisa hutang (Log Q-142); [Batal] tidak menyimpan
    await pressExact('Simpan sebagai Hutang', true);
    await sleep(600);
    ok(`${tag} [Simpan sebagai Hutang] → konfirmasi atas nama + sisa hutang`, (await has('Catat sebagai hutang?')) && (await has('Atas nama')) && (await has('Budi Rahman')) && (await has(`Rp${(total - 20000).toLocaleString('id-ID')}`)));
    await layout(`${tag} konfirmasi hutang`);
    if (w === 393) await page.screenshot({ path: `shots/t09-${mode}-konfirmasi-hutang.png` });
    await pressExact('Batal', true);
    await sleep(500);
    ok(`${tag} [Batal] → tidak tersimpan`, !(await has('Catat sebagai hutang?')) && (await page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]').length)) === 0);
    // Kembali ke Tunai: isian Tunai tetap
    await pressExact('Tunai');
    await sleep(400);
    ok(`${tag} kembali ke Tunai → [Simpan Transaksi]`, await page.evaluate(() => [...document.querySelectorAll('[aria-label="Simpan Transaksi"]')].some((e) => e.getClientRects().length)));

    // ← kembali ke Keranjang
    await pressExact('Kembali');
    await sleep(1200);
    ok(`${tag} ← → Keranjang`, page.url().endsWith('/t05'));

    // Pembanding UAT (versi lama, `?cepat=halaman`): tombol cepat tetap sebaris di halaman saat keypad terbuka
    await open('/t08?cepat=halaman');
    await pressExact('Uang Diterima: Rp0');
    await sleep(800);
    ok(`${tag} pembanding UAT: tombol cepat tetap di halaman saat mengetik`, await page.evaluate(() => {
      const q = [...document.querySelectorAll('[aria-label="Uang Pas"]')].filter((e) => e.getClientRects().length).at(-1)?.getBoundingClientRect();
      const k = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1)?.getBoundingClientRect();
      return !!q && !!k && q.bottom <= k.top;
    }));

    // ---- T-09 simpan sungguhan (Log Q-142): Tunai langsung tersimpan; Hutang dikonfirmasi; jam HP mundur; hapus pelanggan ----
    const txCount = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]').length);
    const stockOf = (n) => page.evaluate((n) => JSON.parse(localStorage.getItem('db.products')).find((p) => p.name === n).stock, n);
    const budiId = await page.evaluate(() => JSON.parse(localStorage.getItem('db.customers')).find((c) => c.name === 'Budi Rahman').id);
    // Keranjang baru lalu jalur asli Dashboard → Catat Transaksi → Keranjang → Pembayaran (Catat Transaksi ada di tumpukan)
    const toPayment = async (customerId) => {
      await page.evaluate((customerId) => {
        const ps = JSON.parse(localStorage.getItem('db.products'));
        const id = (n) => ps.find((p) => p.name === n).id;
        localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Kopi ABC Susu'), qty: 2, mode: 'sisa' }], updatedAt: new Date().toISOString(), ...(customerId ? { customerId } : {}) }));
      }, customerId);
      await open('/u01');
      await pressExact('Catat Transaksi');
      await sleep(1300);
      await pressExact('Lihat Keranjang');
      await sleep(1300);
      await pressExact('Lanjut Bayar');
      await sleep(1300);
    };
    const kopiBefore = await stockOf('Kopi ABC Susu');
    await toPayment();
    await pressExact('Uang Pas');
    await sleep(300);
    await pressExact('Simpan Transaksi', true);
    await sleep(1500);
    ok(`${tag} T-09 Tunai: langsung tersimpan tanpa dialog → Layar Nota "Tersimpan · TRX-…"`, page.url().includes('/t10') && (await has('Tersimpan · TRX-')) && (await txCount()) === 1);
    ok(`${tag} T-09 Tunai: stok berkurang, keranjang kosong`, (await stockOf('Kopi ABC Susu')) === kopiBefore - 2 && !(await page.evaluate(() => localStorage.getItem('transaksi.keranjang'))));

    // Hutang dengan uang muka → konfirmasi → tersimpan
    await toPayment(budiId);
    await pressExact('Hutang');
    await sleep(500);
    ok(`${tag} T-09 Budi belum berhutang → tanpa baris "Hutang sebelumnya"`, !(await has('Hutang sebelumnya')));
    await pressExact('Bayar sebagian (kalau ada): Rp0');
    await sleep(700);
    await keys('1', 'tiga nol');
    await pressExact('Tutup keypad', true);
    await sleep(500);
    await pressExact('Simpan sebagai Hutang', true);
    await sleep(600);
    await pressExact('Simpan', true);
    await sleep(1500);
    const debtSaved = await page.evaluate(() => {
      const t = JSON.parse(localStorage.getItem('db.transactions') || '[]').at(-1);
      const d = JSON.parse(localStorage.getItem('db.debtPayments') || '[]');
      return { method: t?.paymentMethod, status: t?.paymentStatus, dp: d.length, total: t?.total };
    });
    ok(`${tag} T-09 Hutang: tersimpan (Belum lunas + uang muka) → Layar Nota "Sisa hutang"`, page.url().includes('/t10') && (await has('Status: Belum lunas')) && debtSaved.method === 'HUTANG' && debtSaved.status === 'BELUM_LUNAS' && debtSaved.dp === 1, JSON.stringify(debtSaved));

    // Pelanggan yang sudah berhutang: "Hutang sebelumnya" + "Total hutang Budi Rahman"
    await toPayment(budiId);
    await pressExact('Hutang');
    await sleep(500);
    ok(`${tag} T-09 Hutang transaksi ini + Hutang sebelumnya = Total hutang (Log Q-162)`, (await has('Hutang sebelumnya')) && (await has('Total hutang Budi Rahman')) && rp(await rowValue('Hutang sebelumnya')) === debtSaved.total - 1000 && rp(await rowValue('Hutang transaksi ini')) + rp(await rowValue('Hutang sebelumnya')) === rp(await rowValue('Total hutang Budi Rahman')));
    await layout(`${tag} hutang sebelumnya`);
    // "Hutang sebelumnya" bisa ditekan → daftar hutang lama pelanggan (T-17, Log Q-161); Kembali → Pembayaran
    await pressExact(`Hutang sebelumnya ${await rowValue('Hutang sebelumnya').then((v) => 'Rp' + rp(v).toLocaleString('id-ID'))}. Lihat transaksinya`);
    await sleep(1300);
    ok(`${tag} [Hutang sebelumnya] → Hutang Pelanggan Budi Rahman`, page.url().includes('/t17') && (await has('Budi Rahman')) && (await has('Transaksi belum lunas')));
    await pressExact('Kembali');
    await sleep(1200);
    ok(`${tag} Kembali → Pembayaran (Hutang tetap terpilih)`, page.url().includes('/t08') && (await has('Hutang sebelumnya')));
    if (w === 393) await page.screenshot({ path: `shots/t09-${mode}-hutang-sebelumnya.png` });

    // Jam HP mundur: transaksi terakhir dibuat "besok" → peringatan; [Periksa dulu] tidak menyimpan; [Simpan saja] menyimpan
    await page.evaluate(() => {
      const ts = JSON.parse(localStorage.getItem('db.transactions'));
      ts.at(-1).createdAt = new Date(Date.now() + 86400000).toISOString();
      localStorage.setItem('db.transactions', JSON.stringify(ts));
    });
    await pressExact('Tunai');
    await sleep(400);
    await pressExact('Uang Pas');
    await sleep(300);
    await pressExact('Simpan Transaksi', true);
    await sleep(600);
    ok(`${tag} T-09 jam HP mundur → peringatan "Periksa jam HP"`, (await has('Periksa jam HP')) && (await has('lebih awal dari transaksi terakhir')));
    await layout(`${tag} jam mundur`);
    if (w === 393) await page.screenshot({ path: `shots/t09-${mode}-jam-mundur.png` });
    await pressExact('Periksa dulu', true);
    await sleep(500);
    ok(`${tag} T-09 [Periksa dulu] → tidak tersimpan`, (await txCount()) === 2 && page.url().endsWith('/t08'));
    await pressExact('Simpan Transaksi', true);
    await sleep(600);
    await pressExact('Simpan saja', true);
    await sleep(1500);
    ok(`${tag} T-09 [Simpan saja] → tersimpan, nomor tidak kembar`, (await txCount()) === 3 && (await page.evaluate(() => new Set(JSON.parse(localStorage.getItem('db.transactions')).map((t) => t.number)).size)) === 3);

    // Pelanggan yang masih berhutang tidak bisa dihapus (dijelaskan)
    await open('/t20');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith('Budi Rahman, '))?.click());
    await sleep(600);
    await pressExact('Hapus Pelanggan');
    await sleep(600);
    ok(`${tag} T-09 hapus pelanggan berhutang → "Belum bisa dihapus" + jumlah hutangnya`, (await has('Belum bisa dihapus')) && (await has('masih punya hutang')) && !(await has('Hapus Pelanggan?')));
    await pressExact('OK', true);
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
