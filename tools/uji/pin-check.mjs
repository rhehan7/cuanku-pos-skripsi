// Uji alur PIN pemilik (Log Q-172), 2 ukuran × 2 mode (argumen `one` = 393 saja). Data sendiri: produk contoh.
// Nyalakan PIN (PIN mudah ditolak, ulangan berbeda ditolak), gerbang di Pengaturan Toko (salah → sisa percobaan, Tutup →
// tidak berubah, benar → tersimpan), kunci sementara, "Tanya PIN" diingat, Edit Produk ubah harga, Sesuaikan Stok
// kurang, Hapus Produk, lalu Matikan PIN. Angka dibandingkan dengan isi penyimpanan, bukan angka tetap.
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
    // Elemen terlihat dengan aria-label sama persis (x) atau diawali `l`; `last` = yang paling akhir (mis. tombol keypad lembar)
    const press = (l, x = false, last = false) =>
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
    // Pilihan Pengaturan Toko ada di lembar yang dibuka kolom pilihan ▼ (Pengaturan Toko ringkas, Log Q-307): kolomnya
    // dibuka dulu, lalu pilihannya ditekan. Pilihan Pembulatan harga vs Tanya PIN dibedakan dari namanya
    const fieldOf = (l) => (['Per item', 'Per total transaksi', 'Mati. Harga'].includes(l) ? 'Pembulatan harga' : 'Tanya PIN');
    const radio = async (label) => {
      await page.evaluate((f) => [...document.querySelectorAll(`[aria-label^="${f}:"]`)].find((e) => e.getClientRects().length)?.click(), fieldOf(label));
      await sleep(700);
      return page.evaluate((l) => {
        const e = [...document.querySelectorAll('[role=radio]')].find((r) => r.getClientRects().length && (r.getAttribute('aria-label') || '').startsWith(l.includes('.') ? l : `${l}.`));
        e?.click();
        return !!e;
      }, label);
    };
    // Pilihan yang dipakai = nilai di label kolom pilihannya ("Pembulatan harga: Per item")
    const checked = (label) => page.evaluate((f) => [...document.querySelectorAll(`[aria-label="${f}"]`)].some((e) => e.getClientRects().length), `${fieldOf(label)}: ${label}`);
    // Ketik PIN lewat tombol keypad lembar (paling akhir di halaman: lembar digambar di atas isi)
    const pin = async (digits) => {
      for (const d of digits) {
        await press(d, true, true);
        await sleep(70);
      }
      await sleep(500);
    };
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, true, true);
        await sleep(60);
      }
      await press('Tutup keypad', true, true);
      await sleep(400);
    };
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const stored = (k) => page.evaluate((k) => localStorage.getItem(k), k);
    const product = (name) => page.evaluate((n) => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === n && !p.archivedAt), name);
    const sheetOpen = () => has('Masukkan PIN pemilik');

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(900);

    // 1. Nyalakan PIN: bawaan mati; PIN mudah ditebak & ulangan berbeda ditolak dengan alasan
    await open('/u02');
    ok(`${tag} bawaan: PIN mati, dijelaskan apa yang tidak terlindungi`, (await has('PIN mati')) && (await has('Siapa pun yang memegang HP ini bisa')));
    await press('Nyalakan PIN', true);
    await sleep(700);
    ok(`${tag} [Nyalakan PIN] → Buat PIN baru`, await has('Buat PIN baru'));
    await layout(`${tag} lembar buat PIN`);
    if (w === 393) await page.screenshot({ path: `shots/pin-buat-${mode}.png` });
    await pin('123456');
    ok(`${tag} 123456 ditolak (berurutan)`, (await has('berurutan')) && (await has('Buat PIN baru')));
    await pin(PIN);
    ok(`${tag} 6 angka → Ulangi PIN baru`, await has('Ulangi PIN baru'));
    await pin('111222');
    ok(`${tag} ulangan berbeda → dijelaskan, kembali ke Buat PIN baru`, (await has('tidak sama')) && (await has('Buat PIN baru')));
    await pin(PIN);
    await pin(PIN);
    ok(`${tag} PIN tersimpan sebagai sidik (bukan angkanya)`, !!(await stored('pin.hash')) && (await stored('pin.hash')) !== PIN && (await has('PIN menyala')));

    // 2. Gerbang di Pengaturan Toko: pembulatan
    const before = JSON.parse((await stored('setting.harga')) || '{}').rounding;
    const target = before === 'total' ? 'Per item' : 'Per total transaksi';
    await radio(target);
    await sleep(700);
    ok(`${tag} ubah pembulatan → lembar PIN dengan alasannya`, (await sheetOpen()) && (await has('untuk mengubah pembulatan harga')));
    await layout(`${tag} lembar PIN`);
    if (w === 393) await page.screenshot({ path: `shots/pin-cek-${mode}.png` });
    await pin('000111');
    ok(`${tag} PIN salah → sisa percobaan`, await has('PIN salah. Sisa 4 kali lagi'));
    await press('Tutup', true, true);
    await sleep(500);
    ok(`${tag} [Tutup] → pembulatan tidak berubah`, JSON.parse((await stored('setting.harga')) || '{}').rounding === before && !(await sheetOpen()));
    await radio(target);
    await sleep(700);
    await pin(PIN);
    ok(`${tag} PIN benar → pembulatan berubah`, JSON.parse((await stored('setting.harga')) || '{}').rounding !== before && (await checked(target)));

    // 3. Kunci sementara setelah 5 kali salah; tombol angka menjelaskan
    await radio(before === 'total' ? 'Per total transaksi' : before === 'item' ? 'Per item' : 'Mati. Harga');
    await sleep(700);
    for (let i = 0; i < 5; i++) await pin('000111');
    ok(`${tag} 5 kali salah → dikunci 30 detik`, (await has('Coba lagi dalam')) && (await has('dikunci sementara')), `${before} ${await stored('setting.harga')} sheet=${await sheetOpen()} fails=${await stored('pin.fails')}`);
    await press('1', true, true);
    await sleep(400);
    ok(`${tag} angka saat dikunci → dijelaskan`, await has('PIN dikunci sementara. Coba lagi dalam'));
    await press('Tutup', true, true);
    // Kunci dilepas langsung di penyimpanan supaya uji tidak menunggu 30 detik. Halaman dimuat ulang dulu: saat
    // ditinggalkan, kunci yang masih berjalan disimpan lagi (lapisan Log Q-179), jadi baru dihapus di halaman baru
    // sebelum PIN dipakai, lalu dimuat ulang sekali lagi
    await open('/u02');
    await page.evaluate(() => {
      localStorage.removeItem('pin.fails');
      localStorage.removeItem('pin.lockMs');
    });
    await open('/u02');

    // 4. Tanya PIN: diingat 5 menit (mengubahnya selalu meminta PIN) → aksi berikutnya tanpa PIN
    await radio('Diingat 5 menit');
    await sleep(700);
    ok(`${tag} ubah "Tanya PIN" → selalu meminta PIN`, await has('untuk mengubah pengaturan PIN'));
    await pin(PIN);
    ok(`${tag} Diingat 5 menit tersimpan`, (await stored('pin.remember')) === '5');
    // "Mati. Harga…": pilihan Mati milik Pembulatan (Klasik juga punya "Mati" di Petunjuk penggunaan)
    await radio('Mati. Harga');
    await sleep(700);
    ok(`${tag} masih diingat → pembulatan langsung berubah tanpa PIN`, !(await sheetOpen()) && JSON.parse((await stored('setting.harga')) || '{}').rounding === 'mati', `sheet=${await sheetOpen()} ${await stored('setting.harga')}`);
    // Pita "PIN diingat · [Kunci sekarang]" (Log Q-179): tampil selama diingat; ditekan → aksi berikutnya meminta PIN lagi
    ok(`${tag} pita "PIN diingat" + [Kunci sekarang] tampil`, (await has('PIN diingat')) && (await press('Kunci sekarang', false)));
    await sleep(500);
    ok(`${tag} [Kunci sekarang] → pita hilang`, !(await has('PIN diingat')));
    await radio('Per item');
    await sleep(700);
    ok(`${tag} setelah dikunci → aksi berikutnya meminta PIN lagi`, await sheetOpen());
    await press('Tutup', true, true);
    await sleep(500);
    await radio('Setiap kali');
    await sleep(700);
    ok(`${tag} pengaturan PIN tetap ditanya walau masih diingat`, await sheetOpen());
    await pin(PIN);
    ok(`${tag} kembali ke Setiap kali`, (await stored('pin.remember')) === '0');

    // 5. Edit Produk: ubah harga jual → PIN di akhir; Sesuaikan Stok kurang → PIN
    const kopi = await product('Kopi ABC Susu');
    await open(`/p06?id=${kopi.id}`);
    await press('Harga Jual');
    await sleep(300);
    await press('Kosongkan', true, true);
    await keys([...String(kopi.price + 100)]);
    await press('Simpan Perubahan', true);
    await sleep(800);
    ok(`${tag} Edit Produk ubah harga → lembar PIN`, (await sheetOpen()) && (await has('untuk mengubah harga')));
    await pin(PIN);
    await sleep(800);
    ok(`${tag} PIN benar → harga tersimpan`, (await product('Kopi ABC Susu')).price === kopi.price + 100);

    await open(`/p09?id=${kopi.id}`);
    await press('Kurang', true);
    await sleep(300);
    await press('Jumlah');
    await sleep(300);
    await keys(['1']);
    await press('Alasan');
    await sleep(500);
    await press('Barang Rusak');
    await sleep(900);
    await press('Sesuaikan Stok', true);
    await sleep(800);
    ok(`${tag} Sesuaikan Stok kurang → lembar PIN`, (await sheetOpen()) && (await has('untuk mengurangi stok')));
    await pin(PIN);
    await sleep(900);
    ok(`${tag} PIN benar → stok berkurang`, (await product('Kopi ABC Susu')).stock === kopi.stock - 1);

    // 6. Hapus Produk (produk stok 0) → dialog → [Hapus] → PIN
    const zero = await page.evaluate(() => {
      const ps = JSON.parse(localStorage.getItem('db.products') || '[]');
      const p = ps.find((x) => !x.archivedAt && x.name !== 'Kopi ABC Susu');
      p.stock = 0;
      p.inventoryValue = 0;
      localStorage.setItem('db.products', JSON.stringify(ps));
      return p;
    });
    await open('/p01');
    await press(zero.name);
    await sleep(600);
    await press('Hapus Produk', true);
    await sleep(600);
    await press('Hapus', true, true);
    await sleep(700);
    ok(`${tag} Hapus Produk → lembar PIN`, (await sheetOpen()) && (await has('untuk menghapus produk')));
    await pin(PIN);
    await sleep(800);
    ok(`${tag} PIN benar → produk dihapus (arsip)`, !(await product(zero.name)));

    // 7. Matikan PIN (selalu meminta PIN)
    await open('/u02');
    await press('Matikan PIN', true);
    await sleep(700);
    ok(`${tag} [Matikan PIN] → lembar PIN`, (await sheetOpen()) && (await has('untuk mematikan PIN')));
    await pin(PIN);
    ok(`${tag} PIN dimatikan`, (await stored('pin.hash')) === null && (await has('PIN mati')));
    await layout(`${tag} pengaturan PIN mati`);

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
