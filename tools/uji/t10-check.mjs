// Uji alur T-10 Layar Nota, 2 ukuran × 2 mode (argumen `one` = 393 saja), plus tinggi pendek 690.
// Data sendiri: produk contoh + keranjang ditulis ke draf, transaksi disimpan lewat alur asli Pembayaran.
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
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const rowValue = (label) =>
      page.evaluate((label) => {
        const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent.replace(/\u2060/g, '') === label && e.getClientRects().length).at(-1);
        return l?.parentElement ? l.parentElement.innerText.replace(label, '').trim() : null;
      }, label);
    // Tombol utuh di dalam layar (bagian bawah tetap tidak terpotong)
    const onScreen = (label) =>
      page.evaluate((label) => {
        const e = [...document.querySelectorAll('[aria-label]')].filter((x) => x.getClientRects().length && (x.getAttribute('aria-label') || '').replace(/\u2060/g, '') === label).at(-1);
        if (!e) return false;
        const r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight + 1;
      }, label);
    const txs = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]'));

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);

    // Pratinjau tanpa transaksi → dijelaskan + jalan ke Catat Transaksi (tidak ada contoh mati)
    await open('/t10');
    ok(`${tag} belum ada transaksi → dijelaskan + [Buka Catat Transaksi]`, (await has('Belum ada transaksi tersimpan')) && (await pressExact('Buka Catat Transaksi')));
    await sleep(1000);

    // Keranjang 5 item (nota panjang) → Pembayaran → Uang Pas → Simpan → Layar Nota
    const toPayment = async (customer) => {
      await page.evaluate((customer) => {
        const ps = JSON.parse(localStorage.getItem('db.products'));
        const id = (n) => ps.find((p) => p.name === n).id;
        const cs = JSON.parse(localStorage.getItem('db.customers') || '[]');
        const items = ['Kopi ABC Susu', 'Teh Botol 450 ml', 'Gula Pasir', 'Telur Ayam', 'Beras Pandan Wangi'].map((n) => ({ productId: id(n), qty: ps.find((p) => p.name === n).unit === 'kg' ? 500 : 2, mode: 'sisa' }));
        localStorage.setItem('transaksi.keranjang', JSON.stringify({ items, updatedAt: new Date().toISOString(), extraDiscount: 1000, ...(customer ? { customerId: cs.find((c) => c.name === customer)?.id } : {}) }));
      }, customer);
      await open('/u01');
      await pressExact('Catat Transaksi');
      await sleep(1300);
      await pressExact('Lihat Keranjang');
      await sleep(1300);
      if (customer) {
        await pressExact('Isi pelanggan contoh');
        await sleep(600);
      }
      await pressExact('Lanjut Bayar');
      await sleep(1300);
    };
    await toPayment();
    const total = rp(await rowValue('Total'));
    await pressExact('Uang Pas');
    await sleep(300);
    await pressExact('Simpan Transaksi', true);
    await sleep(1500);
    const tx = (await txs()).at(-1);
    ok(`${tag} simpan Tunai → Layar Nota transaksi itu`, page.url().includes('/t10') && page.url().includes(tx?.id) && (await has(`Tersimpan · ${tx?.number}`)));
    ok(`${tag} Kembalian besar di atas = 0 (uang pas)`, rp(await rowValue('Kembalian')) === 0);
    const notaText = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Nota TRX-"]')].at(-1)?.innerText ?? '');
    ok(`${tag} nota: nama toko, nomor, item, Diskon tambahan, Total, Bayar, Kembalian, penutup; Total = Pembayaran`, ['Kopi ABC Susu 2 pcs', 'Diskon tambahan', 'Total', 'Bayar', 'Kembalian', 'Terima kasih telah berbelanja', tx.number].every((s) => norm(notaText).includes(s)) && tx.total === total && norm(notaText).includes(`Rp${total.toLocaleString('id-ID')}`), `${total} ${tx.total} ${JSON.stringify(norm(notaText).slice(0, 160))}`);
    ok(`${tag} [Selesai] utama + [Cetak] [Bagikan] + status printer terlihat utuh`, (await onScreen('Selesai')) && (await onScreen('Cetak')) && (await onScreen('Bagikan')) && (await onScreen('Printer: Belum tersambung')), `${await onScreen('Selesai')} ${await onScreen('Cetak')} ${await onScreen('Bagikan')} ${await onScreen('Printer: Belum tersambung')}`);
    // Tanggal tidak terpatah dan nomor TRX utuh di dalam nota (sebaris bila muat, nomor turun bila sempit; Log Q-147)
    const headerOk = () =>
      page.evaluate((num) => {
        const leaf = (re) => [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.getClientRects().length && re.test(e.textContent.replace(/⁠/g, ''))).at(-1);
        const date = leaf(/^\d\d\/\d\d\/\d{4} \d\d:\d\d$/);
        const nr = leaf(new RegExp(`^${num}$`));
        const paper = [...document.querySelectorAll('[aria-label^="Nota TRX-"]')].at(-1)?.getBoundingClientRect();
        if (!date || !nr || !paper) return false;
        const d = date.getBoundingClientRect();
        const n = nr.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(date).lineHeight) || d.height;
        return d.height < lh * 1.5 && n.height < lh * 1.5 && n.left >= paper.left && n.right <= paper.right + 0.5;
      }, tx.number);
    ok(`${tag} tanggal tidak terpatah, nomor TRX utuh`, await headerOk());
    await page.setViewport({ width: 320, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} lebar 320: tanggal tidak terpatah, nomor TRX utuh (turun ke baris sendiri)`, await headerOk());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    await layout(`${tag} nota tunai`);
    if (w === 393) await page.screenshot({ path: `shots/t10-${mode}.png` });

    // Cetak / Sambungkan / Bagikan di pratinjau web → dijelaskan (jangan pernah diam)
    await pressExact('Cetak', true);
    await sleep(500);
    ok(`${tag} [Cetak] → dijelaskan (pratinjau tanpa modul printer)`, await has('Cetak nota butuh aplikasi Cuanku versi lengkap'));
    await sleep(3500);
    await pressExact('Sambungkan', true);
    await sleep(500);
    ok(`${tag} [Sambungkan] → dijelaskan`, await has('Cetak nota butuh aplikasi Cuanku versi lengkap'));
    await sleep(3500);
    await pressExact('Bagikan', true);
    await sleep(500);
    ok(`${tag} [Bagikan] di web → "hanya bisa di HP"`, await has('Bagikan nota hanya bisa di HP'));

    // Tinggi pendek: nota digulir, tombol bawah tetap utuh
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} tinggi 690: [Selesai] [Cetak] [Bagikan] tetap utuh`, (await onScreen('Selesai')) && (await onScreen('Cetak')) && (await onScreen('Bagikan')));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);

    // Selesai → Catat Transaksi, keranjang kosong; Kembali dari Catat Transaksi tidak kembali ke nota/pembayaran
    await pressExact('Selesai', true);
    await sleep(1300);
    ok(`${tag} [Selesai] → Catat Transaksi, keranjang kosong`, page.url().endsWith('/t01') && !(await page.evaluate(() => localStorage.getItem('transaksi.keranjang'))));
    await page.goBack();
    await sleep(1200);
    ok(`${tag} Kembali dari Catat Transaksi → tidak ke Nota/Pembayaran`, !page.url().includes('/t10') && !page.url().includes('/t08'), page.url());

    // Kembali (browser/HP) dari Layar Nota = Selesai
    await toPayment();
    await pressExact('Uang Pas');
    await sleep(300);
    await pressExact('Simpan Transaksi', true);
    await sleep(1500);
    await page.goBack();
    await sleep(1200);
    ok(`${tag} Kembali dari Layar Nota → Catat Transaksi`, page.url().endsWith('/t01'), page.url());

    // Hutang → nota dengan Sisa hutang + Status
    await toPayment('Budi Rahman');
    await pressExact('Hutang');
    await sleep(800);
    // Pelanggan dipilih di Pembayaran (Log Q-140): daftar langsung terbuka
    await pressExact('Budi Rahman');
    await sleep(800);
    await pressExact('Simpan sebagai Hutang', true);
    await sleep(600);
    await pressExact('Simpan', true);
    await sleep(1500);
    const debtTotal = (await txs()).at(-1)?.total;
    ok(`${tag} Hutang → nota: Sisa hutang besar = Total, "Status: Belum lunas", nama pelanggan`, page.url().includes('/t10') && rp(await rowValue('Sisa hutang')) === debtTotal && (await has('Status: Belum lunas')) && (await has('Budi Rahman')), `${page.url()} ${await rowValue('Sisa hutang')} ${debtTotal}`);
    await layout(`${tag} nota hutang`);
    if (w === 393) await page.screenshot({ path: `shots/t10-${mode}-hutang.png` });

    // Pratinjau tanpa id → transaksi terakhir
    await open('/t10');
    ok(`${tag} Pratinjau /t10 → transaksi terakhir`, await has((await txs()).at(-1).number));

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
