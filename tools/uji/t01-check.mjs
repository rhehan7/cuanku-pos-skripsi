// Uji alur T-01 Catat Transaksi, 2 ukuran × 2 mode (argumen `one` = 393 saja, kedua mode).
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const DRAFT = 'transaksi.keranjang';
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
    const visible = (l) => page.evaluate((l) => [...document.querySelectorAll('[aria-label]')].some((e) => (e.offsetParent !== null || e.getClientRects().length) && (e.getAttribute('aria-label') || '').startsWith(l)), l);
    const press = (l) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[aria-label]')].filter((e) => e.offsetParent !== null || e.getClientRects().length).find((e) => (e.getAttribute('aria-label') || '').startsWith(l));
        e?.click();
        return !!e;
      }, l);
    // Pesan toast terakhir (teks yang tampil di area pesan)
    const toastHas = async (part) => {
      await sleep(300);
      return (await text()).includes(part);
    };
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const draft = () => page.evaluate((k) => localStorage.getItem(k), DRAFT);
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const typeSearch = async (value) => {
      const hnd = await page.evaluateHandle(() => [...document.querySelectorAll('input')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Cari produk')));
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      if (value) await hnd.type(value);
      await sleep(400);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);

    // Keranjang kosong
    await open('/t01');
    let t = await text();
    ok(`${tag} kosong: tanpa bar keranjang`, !(await visible('Lihat Keranjang')));
    ok(`${tag} kosong: FAB Scan ada`, await visible('Scan'));
    ok(`${tag} kartu: harga + stok, tanpa kategori`, t.includes('Rp2.000/pcs') && t.includes('Stok: 25 pcs') && !t.includes('Makanan Ringan'));
    ok(`${tag} kartu: hanya label Habis`, t.includes('Habis') && !t.includes('Menipis') && !t.includes('Tersedia'));
    await layout(`${tag} kosong`);
    if (w === 393) await page.screenshot({ path: `shots/t01-${mode}-kosong.png` });

    // Produk Habis tidak bisa dipilih, dijelaskan
    await press('Indomie Goreng');
    ok(`${tag} Habis ditekan → dijelaskan`, await toastHas('habis, jadi belum bisa dijual'));
    ok(`${tag} Habis ditekan → keranjang tetap kosong`, (await draft()) === null);

    // Tambah produk lewat Isi Jumlah (T-03): tekan kartu → isi jumlah → [Tambah ke Keranjang]
    const addItem = async (name, ...ks) => {
      await press(name);
      await sleep(1300);
      for (const k of ks) {
        await press(k);
        await sleep(90);
      }
      await press('Tambah ke Keranjang');
      await sleep(1300);
    };
    await addItem('Kopi ABC Susu', '2');
    ok(`${tag} Kopi 2 pcs lewat Isi Jumlah → kembali ke T-01`, page.url().endsWith('/t01'));
    ok(`${tag} kartu Kopi: "Di keranjang: 2 pcs"`, (await text()).includes('Di keranjang: 2 pcs'));
    const bar = await page.evaluate(() => { const e = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+ item/.test(d.textContent)); return e ? getComputedStyle(e).textAlign : null; });
    ok(`${tag} ringkasan bar di tengah`, bar === 'center', bar);
    ok(`${tag} bar: 1 item Rp4.000`, (await text()).includes('1 item  ·  Total Rp4.000'), (await text()).match(/\d+ item.*/)?.[0]);
    // Gula ¼ kg = Rp4.250 → pembulatan Per item ke atas Rp4.500
    await addItem('Gula Pasir', 'seperempat');
    ok(`${tag} bar: 2 item Rp8.500`, (await text()).includes('2 item  ·  Total Rp8.500'), (await text()).match(/\d+ item.*/)?.[0]);
    const fab = await page.evaluate(() => {
      const f = [...document.querySelectorAll('[aria-label="Scan"]')].pop()?.getBoundingClientRect();
      const b = [...document.querySelectorAll('[aria-label="Lihat Keranjang"]')].pop()?.parentElement?.parentElement?.getBoundingClientRect();
      return f && b ? { fabBottom: f.bottom, barTop: b.top } : null;
    });
    ok(`${tag} FAB di atas bar keranjang`, !!fab && fab.fabBottom <= fab.barTop, JSON.stringify(fab));
    await layout(`${tag} berisi`);
    if (w === 393) await page.screenshot({ path: `shots/t01-${mode}-berisi.png` });
    // Produk ketiga (Tepung ½ kg); stok tidak cukup diuji di t03-check
    await addItem('Tepung Terigu', 'setengah');
    ok(`${tag} bar: 3 item`, (await text()).includes('3 item'));

    // Pencarian
    await typeSearch('gula');
    t = await text();
    ok(`${tag} cari "gula" → hanya Gula`, t.includes('Gula Pasir') && !t.includes('Kopi ABC Susu'));
    await typeSearch('sabun mandi');
    ok(`${tag} cari tanpa hasil → pesan`, (await text()).includes('Produk tidak ditemukan'));
    await press('Hapus ketikan pencarian');
    await sleep(300);
    ok(`${tag} hapus ketikan → daftar kembali`, (await text()).includes('Kopi ABC Susu'));

    // [Lihat Keranjang] membuka Keranjang (T-05, uji lengkapnya di t05-check.mjs); Kembali → Catat Transaksi lagi
    await press('Lihat Keranjang');
    await sleep(1300);
    ok(`${tag} [Lihat Keranjang] → T-05`, page.url().endsWith('/t05'));
    await press('Kembali');
    await sleep(1200);
    // [Scan] membuka halaman Scan (T-02, uji lengkapnya di t02-check.mjs); Kembali → Catat Transaksi lagi
    await press('Scan');
    await sleep(1500);
    ok(`${tag} [Scan] → T-02`, page.url().includes('/t02'));
    await press('Kembali');
    await sleep(1200);
    await press('Riwayat Transaksi');
    await sleep(1300);
    ok(`${tag} [Riwayat] → T-12`, page.url().endsWith('/t12'));
    await press('Kembali');
    await sleep(1200);

    // Draf tersimpan: buka ulang → isi kembali, tanpa dialog
    await open('/t01');
    t = await text();
    ok(`${tag} dibuka ulang → keranjang kembali`, t.includes('3 item'), t.match(/\d+ item.*/)?.[0]);
    ok(`${tag} draf hari ini → tanpa dialog`, !t.includes('Lanjutkan transaksi kemarin?'));

    // Draf kemarin → Kosongkan
    await press('Jadikan draf kemarin');
    await sleep(500);
    t = await text();
    ok(`${tag} draf kemarin → dialog`, t.includes('Lanjutkan transaksi kemarin?') && t.includes('3 item'));
    if (w === 393) await page.screenshot({ path: `shots/t01-${mode}-draf.png` });
    await press('Kosongkan');
    await sleep(500);
    ok(`${tag} [Kosongkan] → keranjang kosong, draf dihapus`, !(await visible('Lihat Keranjang')) && (await draft()) === null);

    // Draf kemarin dari Pratinjau → Lanjutkan → dibuka lagi tanpa dialog
    await open('/t01?contoh=kemarin');
    ok(`${tag} contoh=kemarin → dialog 2 item`, (await text()).includes('Lanjutkan transaksi kemarin?') && (await text()).includes('2 item'));
    await press('Lanjutkan');
    await sleep(500);
    ok(`${tag} [Lanjutkan] → bar 2 item`, (await visible('Lihat Keranjang')) && (await text()).includes('2 item'));
    await open('/t01');
    ok(`${tag} dilanjutkan → tidak ditanya lagi`, !(await text()).includes('Lanjutkan transaksi kemarin?'));

    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || /GAGAL/.test(l)).length} GAGAL`);
await browser.close();
