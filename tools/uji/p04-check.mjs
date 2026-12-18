// Uji alur P-04 Tambah Produk + P-01 membaca dari database (versi web), 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(180000);
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const press = (label, role = 'button', exact = false) =>
      page.evaluate(
        (l, r, x) => {
          const el = [...document.querySelectorAll(`[role=${r}]`)].filter((e) => e.offsetParent !== null).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l)));
          el?.click();
          return !!el;
        },
        label,
        role,
        exact,
      );
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, 'button', true);
        await sleep(80);
      }
      await press('Tutup keypad', 'button', true);
      await sleep(400);
    };
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      await hnd.type(value);
      await sleep(200);
    };
    const pickCategory = async (name) => {
      await press('Kategori');
      await sleep(700);
      await press(name, 'radio');
      await sleep(600);
    };

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    ok(`${tag} P-01 data HP kosong → "Belum ada produk"`, (await text()).includes('Belum ada produk'));
    await press('Tambah Produk');
    await sleep(1500);
    ok(`${tag} [Tambah Produk] → P-04`, page.url().endsWith('/p04'), page.url());
    await layout(`${tag} P-04 awal`);
    if (w === 393) await page.screenshot({ path: `shots/p04-${mode}-393-awal.png` });

    // Simpan kosong → pesan per kolom
    await press('Simpan Produk');
    await sleep(600);
    let t = await text();
    ok(`${tag} simpan kosong → error nama, kategori, harga, stok minimum`, ['Isi nama produk.', 'Pilih kategori produk.', 'Isi harga jual per pcs.', 'Isi stok minimum (boleh 0)'].every((x) => t.includes(x)));
    await layout(`${tag} P-04 error`);
    if (w === 393) await page.screenshot({ path: `shots/p04-${mode}-393-error.png` });

    // Isi produk berat lengkap
    await typeInto('Nama Produk', 'Telur Ayam');
    await pickCategory('Sembako');
    await press('berat', 'radio');
    await sleep(400);
    await press('Harga Jual');
    await sleep(500);
    await keys(['3', '0', '5', '0', '0']);
    await press('Stok Saat Ini');
    await sleep(600);
    await keys(['1', '0']);
    await press('Stok Minimum');
    await sleep(600);
    await keys(['5']);
    t = await text();
    ok(`${tag} Harga Beli muncul karena Stok Saat Ini > 0`, t.includes('Harga Beli Stok Saat Ini'));
    await press('Harga Beli Stok Saat Ini');
    await sleep(500);
    await keys(['2', '6', '0', '0', '0']);
    // Barcode lewat Keypad Kode (Log Q-532): angka ditulis apa adanya, 0 di depan tetap, tanpa titik ribuan
    await press('Barcode: ');
    await sleep(500);
    await keys([...'0899000111222']);
    ok(`${tag} Barcode lewat keypad kode: 0 di depan tetap, tanpa titik`, await page.evaluate(() => [...document.querySelectorAll('[role=button]')].some((e) => e.getAttribute('aria-label') === 'Barcode: 0899000111222')));
    t = await text();
    ok(`${tag} error hilang setelah diperbaiki`, !t.includes('Isi nama produk.') && !t.includes('Pilih kategori produk.'));
    await layout(`${tag} P-04 terisi`);
    await press('Simpan Produk');
    await sleep(1800);
    t = await text();
    ok(`${tag} simpan → kembali ke P-01 + pesan`, page.url().endsWith('/p01') && t.includes('Produk Telur Ayam disimpan.'), page.url());
    ok(`${tag} P-01 menampilkan Telur Ayam dari database`, t.includes('Telur Ayam') && t.includes('Rp30.500/kg') && t.includes('Stok: 10 kg'));

    // Nama sama, harga beli > jual, kategori baru, keluar tanpa simpan
    await press('Tambah Produk');
    await sleep(1500);
    await typeInto('Nama Produk', 'telur  AYAM');
    await press('Simpan Produk');
    await sleep(600);
    ok(`${tag} nama sama (beda huruf besar/spasi) → error`, (await text()).includes('Nama ini sudah dipakai produk lain. Pakai nama lain.'));
    await typeInto('Nama Produk', 'Kopi Sachet');
    await press('Kategori');
    await sleep(700);
    await press('Tambah kategori baru');
    await sleep(800);
    await typeInto('Nama kategori', 'sembako');
    await press('Simpan Kategori');
    await sleep(500);
    ok(`${tag} kategori ganda → error`, (await text()).includes('Kategori ini sudah ada. Pilih dari daftar.'));
    await typeInto('Nama kategori', 'Minuman Sachet');
    await press('Simpan Kategori');
    // Pesan bisa menunggu giliran di belakang pesan sebelumnya (toast antre): tunggu sampai 5 detik
    for (let i = 0; i < 25; i++) {
      await sleep(200);
      t = await text();
      if (t.includes('Kategori Minuman Sachet ditambahkan dan dipilih.')) break;
    }
    ok(`${tag} kategori baru disimpan dan dipilih`, t.includes('Kategori Minuman Sachet ditambahkan dan dipilih.') && t.includes('Minuman Sachet'));
    await press('Harga Jual');
    await sleep(500);
    await keys(['1', '5', '0', '0']);
    await press('Stok Saat Ini');
    await sleep(500);
    await keys(['2', '0']);
    await press('Stok Minimum');
    await sleep(500);
    await keys(['0']);
    await press('Harga Beli Stok Saat Ini');
    await sleep(500);
    await keys(['2', '0', '0', '0']);
    ok(`${tag} harga beli > jual → error merah langsung`, (await text()).includes('lebih mahal dari harga jual'));
    await press('Simpan Produk');
    await sleep(700);
    ok(`${tag} simpan → dialog konfirmasi jual rugi`, (await text()).includes('Tetap simpan'));
    await press('Periksa lagi', 'button', true);
    await sleep(500);
    await press('Kembali');
    await sleep(800);
    ok(`${tag} kembali dengan isian → "Keluar tanpa menyimpan?"`, (await text()).includes('Keluar tanpa menyimpan?'));
    await layout(`${tag} dialog keluar`);
    await press('Keluar', 'button', true);
    await sleep(1500);
    t = await text();
    ok(`${tag} [Keluar] → P-01, Kopi Sachet tidak tersimpan`, page.url().endsWith('/p01') && !t.includes('Kopi Sachet'));

    // Pratinjau: isi 13 contoh ke HP (Telur Ayam sudah ada → dilewati)
    await page.evaluate(() => {
      const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
      if (s) s.scrollTop = s.scrollHeight;
    });
    await sleep(500);
    await press('Isi 13 produk contoh');
    await sleep(800);
    t = await text();
    ok(`${tag} isi contoh → 12 produk (Telur Ayam dilewati)`, t.includes('12 produk contoh disimpan di HP ini.'));
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1200);
    ok(`${tag} setelah muat ulang: 13 produk tetap ada`, (await text()).includes('13 produk, urut nama'));
    await layout(`${tag} P-01 data HP`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();
