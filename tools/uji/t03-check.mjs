// Uji alur T-03 Isi Jumlah + T-04 Stok Tidak Cukup (dari kartu T-01), 2 ukuran × 2 mode (argumen `one` = 393 saja).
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
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const has = async (s) => (await text()).includes(s);
    // Label dinormalkan: penahan baris tak terlihat (U+2060) dibuang, spasi tak putus (keepUnits) jadi spasi biasa
    const visible = (l) =>
      page.evaluate((l) => [...document.querySelectorAll('[aria-label]')].some((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/⁠/g, '').replace(/ /g, ' ').startsWith(l)), l);
    const press = (l) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[aria-label]')]
          .filter((e) => e.getClientRects().length)
          .find((e) => (e.getAttribute('aria-label') || '').replace(/⁠/g, '').replace(/ /g, ' ').startsWith(l));
        e?.click();
        return !!e;
      }, l);
    const keys = async (...ks) => {
      for (const k of ks) {
        await press(k);
        await sleep(90);
      }
      await sleep(300);
    };
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    // Tekan kartu produk di T-01 → Isi Jumlah
    const card = async (name) => {
      await press(name);
      await sleep(1300);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const cart = () => page.evaluate(() => JSON.parse(localStorage.getItem('transaksi.keranjang') || '{"items":[]}').items);

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    await open('/u01');
    await press('Catat Transaksi');
    await sleep(1300);

    // Mode tambah, produk berat (Telur Rp28.000/kg, stok 4 kg 200 gram, tanpa paket)
    await card('Telur Ayam');
    ok(`${tag} kartu → Isi Jumlah`, page.url().includes('/t03') && (await has('Telur Ayam')) && (await has('Stok 4 kg 200 gram')));
    // Keypad terbuka saat halaman dibuka (Log Q-85 B): dock keypad tampil (opacity) dan bisa diketik
    const keypadOpen = () =>
      page.evaluate(() => {
        // Tombol penutup keypad berlabel "Tutup keypad" sejak 20/11/2026 (Log Q-325)
        let d = [...document.querySelectorAll('[aria-label="Tutup keypad"]')].find((e) => e.getClientRects().length);
        while (d && getComputedStyle(d).position !== 'absolute') d = d.parentElement;
        return !!d && Number(getComputedStyle(d).opacity) > 0.5;
      });
    // Klik sungguhan (pointer) di tengah elemen yang teksnya diawali `s`, seperti jari menekan layar
    const tapText = async (s) => {
      const r = await page.evaluate((s) => {
        const e = [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent.replace(/⁠/g, '').replace(/ /g, ' ').startsWith(s) && e.getClientRects().length);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { x: b.left + Math.min(20, b.width / 2), y: b.top + b.height / 2 };
      }, s);
      if (r) await page.mouse.click(r.x, r.y);
      await sleep(450);
      return !!r;
    };
    ok(`${tag} keypad langsung terbuka`, await keypadOpen());
    // Tooltip satuan mengambang di bawah [kg | gram] (pemilik 04/11/2026), bukan di keypad, di layar setinggi apa pun
    const tipPos = () =>
      page.evaluate(() => {
        const tip = [...document.querySelectorAll('[role=alert]')].find((e) => e.innerText.includes('kalau ingin mengisi dalam satuan gram'));
        const seg = [...document.querySelectorAll('[role=radiogroup]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Satuan Jumlah'));
        const label = [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent === 'Jumlah');
        const field = [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Jumlah:'));
        if (!tip || !seg) return null;
        const t = tip.getBoundingClientRect();
        const s = seg.getBoundingClientRect();
        return { gap: Math.round(t.top - s.bottom), inView: t.bottom <= innerHeight, labelGap: Math.round(field.getBoundingClientRect().top - label.getBoundingClientRect().bottom), text: tip.innerText };
      });
    const tp = await tipPos();
    ok(`${tag} tooltip mengambang tepat di bawah [kg | gram], label menempel di kolom`, !!tp && tp.gap >= -2 && tp.gap <= 6 && tp.inView && tp.labelGap <= 8, JSON.stringify(tp));
    ok(`${tag} kalimat tooltip pendek`, !!tp && tp.text.includes('Ketuk gram kalau ingin mengisi dalam satuan gram.') && !tp.text.includes('Sekarang mengisi'));
    if (w === 393) await page.screenshot({ path: `shots/t03-${mode}-tooltip.png` });
    // Mengetuk gelembung tooltip tidak menutup keypad (pemilik 04/11/2026)
    const bubble = await page.evaluate(() => {
      const b = [...document.querySelectorAll('[role=alert]')].find((e) => e.innerText.includes('kalau ingin mengisi'))?.getBoundingClientRect();
      return b && { x: b.left + 60, y: b.top + b.height / 2 };
    });
    if (bubble) await page.mouse.click(bubble.x, bubble.y);
    await sleep(450);
    ok(`${tag} ketuk tooltip → keypad tetap terbuka`, !!bubble && (await keypadOpen()) && !!(await tipPos()));
    ok(`${tag} baris harga · stok tetap terlihat di atas Jumlah`, await page.evaluate(() => [...document.querySelectorAll('div')].some((e) => e.children.length === 0 && e.textContent.startsWith('Rp28.000/kg') && e.getBoundingClientRect().top > 50)));
    await press('Mengerti');
    await sleep(300);
    ok(`${tag} [Mengerti] → tooltip tertutup`, !(await tipPos()));
    // Keypad bisa ditutup: [Selesai], atau menekan di luar keypad; menekan kolom membuka lagi (Log Q-85 B)
    await press('Tutup keypad');
    await sleep(450);
    const closedByDone = !(await keypadOpen());
    await press('Jumlah');
    await sleep(450);
    const reopened = await keypadOpen();
    await tapText('Rp28.000/kg');
    const closedByOutside = !(await keypadOpen());
    ok(`${tag} keypad: [Tutup] menutup, kolom membuka, ketuk di luar menutup`, closedByDone && reopened && closedByOutside, JSON.stringify({ closedByDone, reopened, closedByOutside }));
    // Alasan nonaktif tidak ditulis di bawah tombol (kedua mode, Log Q-89); tombol yang ditekan tetap menjelaskan
    const reasonBelow = await has('Isi jumlah dulu');
    await press('Tambah ke Keranjang');
    await sleep(400);
    ok(`${tag} jumlah 0 → tanpa keterangan di bawah tombol, ditekan → pesan`, !reasonBelow && (await has('Isi jumlah dulu')) && page.url().includes('/t03'));
    await sleep(2500);
    await press('Jumlah');
    await sleep(450);
    await layout(`${tag} T-03 kosong`);
    await keys('1', 'seperempat');
    // "Rincian perhitungan ada di bawah." hanya di Klasik (Log Q-97)
    ok(`${tag} 1¼ kg → harga di atas keypad Rp35.000`, (await has('Rp35.000')) && (await has('Rincian perhitungan ada di bawah')) === (mode === 'klasik'));
    await layout(`${tag} T-03 1¼ kg`);
    if (w === 393) await page.screenshot({ path: `shots/t03-${mode}-berat.png` });
    await press('Tambah ke Keranjang');
    await sleep(1300);
    ok(`${tag} [Tambah] → kembali ke T-01`, page.url().endsWith('/t01'));
    ok(`${tag} T-01: penanda + bar`, (await has('Di keranjang: 1¼ kg')) && (await has('1 item  ·  Total Rp35.000')));

    // Mode ubah
    await card('Telur Ayam');
    ok(`${tag} produk di keranjang → mode ubah`, (await has('Ubah Item · Telur Ayam')) && (await visible('Hapus dari Keranjang')));
    // Keterangan tidak ditulis di bawah tombol, tetapi menekan [Simpan] nonaktif tetap menjelaskan lewat pesan ("jangan diam")
    const below = await has('Belum ada perubahan.');
    await press('Simpan');
    await sleep(400);
    ok(`${tag} ubah tanpa perubahan → tanpa keterangan, [Simpan] ditekan → pesan`, !below && (await has('Belum ada perubahan.')) && page.url().includes('/t03'));
    // [Hapus dari Keranjang] (2 baris) dan [Simpan] sama tinggi, label tidak terpotong (pemilik 04/11/2026)
    const btns = await page.evaluate(() =>
      ['Hapus dari Keranjang', 'Simpan'].map((l) => {
        const b = document.querySelector(`[aria-label="${l}"]`);
        const label = [...b.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent.trim());
        return { h: Math.round(b.getBoundingClientRect().height), cut: label.scrollHeight > label.clientHeight + 1 || label.getBoundingClientRect().bottom > b.getBoundingClientRect().bottom };
      }),
    );
    ok(`${tag} [Hapus dari Keranjang] dan [Simpan] sama tinggi, label utuh`, Math.abs(btns[0].h - btns[1].h) <= 1 && !btns[0].cut && !btns[1].cut, JSON.stringify(btns));
    if (w === 393) await page.screenshot({ path: `shots/t03-${mode}-ubah.png` });
    // Angka lama tersorot: angka pertama menggantikannya ([Simpan] tadi menutup keypad → kolom ditekan lagi)
    await sleep(2500);
    await press('Jumlah');
    await sleep(450);
    await keys('2');
    ok(`${tag} ubah: angka lama tersorot diganti → 2 kg Rp56.000`, await has('Rp56.000'));
    await press('Simpan');
    await sleep(1300);
    ok(`${tag} [Simpan] → bar Rp56.000`, page.url().endsWith('/t01') && (await has('Di keranjang: 2 kg')) && (await has('Total Rp56.000')));

    // T-04 Stok Tidak Cukup: 5 kg > stok 4 kg 200 gram
    await card('Telur Ayam');
    await keys('5');
    // Cek stok langsung (Log Q-86 A): pesan merah di bawah kolom sebelum tombol ditekan
    ok(`${tag} 5 kg → pesan stok langsung di bawah kolom`, await has('Jumlah maksimal yang bisa dijual adalah 4 kg 200 gram.'));
    if (w === 393) await page.screenshot({ path: `shots/t03-${mode}-stok.png` });
    await press('Simpan');
    await sleep(600);
    ok(`${tag} melebihi stok → Dialog Stok Tidak Cukup`, (await has('Stok Tidak Cukup')) && (await has('Stok Telur Ayam tersisa 4 kg 200 gram. Jumlah maksimal yang bisa dijual adalah 4 kg 200 gram.')));
    ok(`${tag} Stok Tidak Cukup: [Sesuaikan Stok] + [Pakai …] + [Tutup]`, (await visible('Sesuaikan Stok')) && (await visible('Pakai 4 kg 200 gram')) && (await visible('Tutup')));
    await layout(`${tag} T-04`);
    if (w === 393) await page.screenshot({ path: `shots/t04-${mode}.png` });
    await press('Pakai 4 kg 200 gram');
    await sleep(500);
    ok(`${tag} [Pakai …] → jumlah = sisa stok, Rp117.600 dibulatkan Rp118.000`, (await has('4,2')) && (await has('Rp118.000')));
    await press('Simpan');
    await sleep(1300);
    ok(`${tag} disimpan sisa stok`, (await cart()).find((i) => i.qty === 4200) !== undefined);

    // Harga sendiri (Kopi ABC Susu Rp2.000/pcs)
    await card('Kopi ABC Susu');
    await keys('1', '3');
    ok(`${tag} Kopi 13 pcs → Rp26.000`, await has('Rp26.000'));
    await press('Tentukan harga sendiri');
    await sleep(600);
    ok(`${tag} harga sendiri: kolom terisi harga hitungan`, await visible('Harga untuk 13 pcs'));
    await keys('2', '5', 'tiga nol');
    ok(`${tag} harga sendiri lebih rendah → diskon`, (await has('Diskon Rp1.000 dari harga hitungan')) && (await has('Rp25.000')));
    if (w === 393) await page.screenshot({ path: `shots/t03-${mode}-harga-sendiri.png` });
    await keys('Kosongkan', '3', '0', 'tiga nol');
    ok(`${tag} harga sendiri lebih tinggi → bukan diskon`, (await has('+Rp4.000 dari harga hitungan Rp26.000')) && (await has('(bukan diskon, tidak tampil di nota)')));
    // Jumlah diubah setelah harga diisi → harga sendiri dilepas
    await press('Jumlah');
    await sleep(300);
    await keys('Kosongkan', '1', '2');
    ok(`${tag} jumlah berubah → harga dihitung ulang`, (await has('Jumlah berubah, harga dihitung ulang')) && !(await visible('Harga untuk')));
    await press('Tambah ke Keranjang');
    await sleep(1300);
    ok(`${tag} Kopi masuk keranjang`, (await has('Di keranjang: 12 pcs')) && (await has('2 item')));

    // Harga di bawah modal (C.5): harga sendiri Rp1.000 untuk 12 pcs
    await card('Kopi ABC Susu');
    await press('Tentukan harga sendiri');
    await sleep(500);
    await keys('1', 'tiga nol');
    // Log Q-96: Rp1.000 (4 digit) < modal 12 pcs (5 digit) → selama keypad terbuka pesan belum tampil; setelah [Selesai] tampil
    const lossMsg = 'Harga yang dimasukkan yaitu Rp1.000 lebih murah dari harga modal';
    ok(`${tag} di bawah modal, digit masih kurang → belum ada pesan selama diketik`, !(await has(lossMsg)));
    await press('Tutup keypad');
    await sleep(400);
    ok(`${tag} di bawah modal → error merah di kolom setelah keypad ditutup`, await has(lossMsg));
    await press('Simpan');
    await sleep(600);
    // Rp1.000 untuk 12 pcs (harga hitungan Rp24.000) jauh berbeda sekaligus di bawah modal → SATU dialog berisi keduanya
    // (Log Q-101 e, digabung 05/11/2026), bukan dua dialog berturut-turut
    ok(`${tag} harga sendiri jauh berbeda → konfirmasi dulu`, (await has('Harga jauh berbeda')) && (await has('jauh berbeda dari harga hitungan')));
    ok(`${tag} jauh berbeda + di bawah modal → digabung satu dialog`, (await has('sengaja dijual rugi, harga tetap bisa disimpan')) && !(await has('Harga di bawah modal')));
    await press('Periksa lagi');
    await sleep(400);

    // Hapus dari Keranjang
    await press('Hapus dari Keranjang');
    await sleep(1300);
    ok(`${tag} [Hapus dari Keranjang] → kembali, item hilang`, page.url().endsWith('/t01') && !(await has('Di keranjang: 12 pcs')) && (await has('Kopi ABC Susu dihapus dari keranjang')));

    // Kembali tanpa menambah: keranjang tidak berubah
    const before = JSON.stringify(await cart());
    await card('Teh Botol 450 ml');
    await keys('3');
    await press('Kembali');
    await sleep(1200);
    ok(`${tag} ← tanpa menambah → keranjang tetap`, JSON.stringify(await cart()) === before && page.url().endsWith('/t01'));
    // Log Q-99: tanpa dialog, cukup pesan singkat di Catat Transaksi
    ok(`${tag} ← tanpa menambah → pesan singkat`, await has('Teh Botol 450 ml tidak jadi ditambahkan ke keranjang.'));

    // Produk Habis tetap tidak membuka dialog
    await press('Indomie Goreng');
    await sleep(800);
    ok(`${tag} Habis → tidak membuka dialog`, page.url().endsWith('/t01') && (await has('habis, jadi belum bisa dijual')));

    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
