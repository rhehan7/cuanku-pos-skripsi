// Uji alur T-15 Batalkan Transaksi (Log Q-173), 2 ukuran × 2 mode (argumen `one` = 393 saja), plus dialog di tinggi 420.
// Data sendiri: produk contoh + transaksi contoh; stok dan status dibandingkan dengan isi penyimpanan, bukan angka tetap.
// Versi usulan (pilihan alasan), [Kembali] tidak mengubah apa pun, "Lainnya" + teks, transaksi hutang (uang & sisa
// hutang disebut), PIN pemilik menyala → diminta sesudah dialog, versi spesifikasi (`&batal=teks`, alasan teks bebas).
import { createHash, randomUUID } from 'node:crypto';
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
const rpText = (n) => `Rp${n.toLocaleString('id-ID')}`;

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
    const press = (l, x = true, last = false) =>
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
    const chip = (label) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[role=radio]')].find((r) => r.getClientRects().length && (r.getAttribute('aria-label') || r.innerText).trim().endsWith(l));
        e?.click();
        return !!e;
      }, label);
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.getClientRects().length), label);
      await hnd.click({ clickCount: 3 });
      await hnd.type(value);
      await sleep(200);
    };
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const stored = () => page.evaluate(() => ({ txs: JSON.parse(localStorage.getItem('db.transactions') || '[]'), pays: JSON.parse(localStorage.getItem('db.debtPayments') || '[]'), products: JSON.parse(localStorage.getItem('db.products') || '[]') }));
    const stockOf = (s, id) => s.products.find((p) => p.id === id)?.stock;
    const txOf = async (id) => (await stored()).txs.find((t) => t.id === id);
    // Isi dialog berada di dalam batas layar (tombol dialog terlihat utuh)
    const dialogFits = () =>
      page.evaluate(() => ['Kembali', 'Batalkan Transaksi'].every((l) => {
        const e = [...document.querySelectorAll(`[aria-label="${l}"]`)].filter((x) => x.getClientRects().length).at(-1);
        const r = e?.getBoundingClientRect();
        return !!r && r.top >= 0 && r.bottom <= window.innerHeight;
      }));

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh', false);
    await sleep(800);
    await open('/t12');
    await press('Isi transaksi contoh');
    await sleep(1500);
    let s = await stored();
    const cash = s.txs.find((t) => t.status === 'VALID' && t.paymentMethod === 'TUNAI');
    const debt = s.txs.find((t) => t.status === 'VALID' && t.paymentMethod === 'HUTANG' && s.pays.some((p) => p.transactionId === t.id && p.status === 'VALID'));

    // 1. Tunai, versi usulan: isi dialog, [Kembali] tidak mengubah apa pun
    await open(`/t13?id=${cash.id}`);
    await press('Batalkan Transaksi');
    await sleep(600);
    ok(`${tag} dialog: nomor + total, akibat, uang kembali Tunai, tidak bisa diurungkan`, (await has('Batalkan Transaksi?')) && (await has(`${cash.number} · ${rpText(cash.total)}`)) && (await has('Stok barangnya dikembalikan')) && (await has(`Bila uangnya sudah diterima, kembalikan ${rpText(cash.total)} ke pembeli.`)) && (await has('Pembatalan tidak bisa diurungkan.')));
    ok(`${tag} usulan: pilihan alasan sekali ketuk, tanpa kolom ketik`, (await has('Salah catat')) && (await has('Pembeli tidak jadi')) && (await has('Barang dikembalikan')) && !(await has('Tulis alasannya')));
    ok(`${tag} dialog muat di layar`, await dialogFits());
    await layout(`${tag} dialog batal usulan`);
    if (w === 393) await page.screenshot({ path: `shots/t15-${mode}.png` });
    // Tinggi pendek 420 (aturan dialog): tombol tetap terlihat, isi digulir
    await page.setViewport({ width: w, height: 420, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(500);
    ok(`${tag} tinggi 420: tombol dialog utuh`, await dialogFits());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(400);
    await press('Kembali', true, true);
    await sleep(500);
    ok(`${tag} [Kembali] → transaksi tetap sah`, (await txOf(cash.id)).status === 'VALID' && !(await has('Batalkan Transaksi?')));

    // 2. "Lainnya" + teks → disimpan; stok kembali sebesar jumlah item
    const before = await stored();
    await press('Batalkan Transaksi');
    await sleep(600);
    await chip('Lainnya');
    await sleep(400);
    ok(`${tag} Lainnya → kolom ketik muncul`, await has('Tulis alasannya'));
    await typeInto('Tulis alasannya (opsional)', 'Harga keliru');
    await press('Batalkan Transaksi', true, true);
    await sleep(1200);
    s = await stored();
    const c = s.txs.find((t) => t.id === cash.id);
    ok(`${tag} tersimpan: Dibatalkan + alasan teks`, c.status === 'DIBATALKAN' && c.cancelReason === 'Harga keliru', `${c.status} ${c.cancelReason}`);
    ok(`${tag} stok setiap item kembali`, cash.items.every((it) => stockOf(s, it.productId) === stockOf(before, it.productId) + it.qty));
    ok(`${tag} layar: label Dibatalkan + alasan, tombol Edit/Batalkan hilang, pemberitahuan`, (await has('Transaksi ini dibatalkan')) && (await has('Alasan: Harga keliru')) && !(await has('Batalkan Transaksi?')) && (await has('Transaksi dibatalkan. Stok barangnya sudah dikembalikan.')));
    ok(`${tag} tombol Batalkan tidak tampil lagi`, !(await page.evaluate(() => [...document.querySelectorAll('[aria-label="Batalkan Transaksi"]')].some((e) => e.getClientRects().length))));

    // 3. Hutang dengan DP + PIN menyala: dialog menyebut uang & sisa hutang; PIN diminta sesudah dialog
    const salt = randomUUID();
    await page.evaluate((v) => {
      localStorage.setItem('pin.salt', v.salt);
      localStorage.setItem('pin.hash', v.hash);
    }, { salt, hash: createHash('sha256').update(`${salt}:${PIN}`).digest('hex') });
    const paid = s.pays.filter((p) => p.transactionId === debt.id && p.status === 'VALID').reduce((a, p) => a + p.amount, 0);
    await open(`/t13?id=${debt.id}`);
    await press('Batalkan Transaksi');
    await sleep(600);
    ok(`${tag} hutang: pembayaran diterima + sisa hutang disebut`, (await has(`Pembayaran ${rpText(paid)} yang sudah diterima perlu dikembalikan ke pembeli.`)) && (await has(`Sisa hutang ${rpText(debt.total - paid)} dihapus dari daftar hutang`)));
    await chip('Pembeli tidak jadi');
    await press('Batalkan Transaksi', true, true);
    await sleep(800);
    ok(`${tag} PIN menyala → lembar PIN sesudah dialog`, (await has('Masukkan PIN pemilik')) && (await has('untuk membatalkan transaksi')) && (await txOf(debt.id)).status === 'VALID');
    for (const d of PIN) {
      await press(d, true, true);
      await sleep(70);
    }
    await sleep(1200);
    s = await stored();
    ok(`${tag} PIN benar → Dibatalkan + alasan pilihan + pembayaran ikut batal`, (await txOf(debt.id)).status === 'DIBATALKAN' && (await txOf(debt.id)).cancelReason === 'Pembeli tidak jadi' && s.pays.filter((p) => p.transactionId === debt.id).every((p) => p.status === 'DIBATALKAN'));
    await page.evaluate(() => {
      localStorage.removeItem('pin.salt');
      localStorage.removeItem('pin.hash');
    });

    // 4. Versi spesifikasi (pembanding UAT): alasan teks bebas
    s = await stored();
    const other = s.txs.find((t) => t.status === 'VALID');
    await open(`/t13?id=${other.id}&batal=teks`);
    await press('Batalkan Transaksi');
    await sleep(600);
    ok(`${tag} spesifikasi: kolom "Alasan (opsional)" teks bebas, tanpa pilihan`, (await page.evaluate(() => [...document.querySelectorAll('input')].some((e) => e.getAttribute('aria-label') === 'Alasan (opsional)'))) && !(await has('Pembeli tidak jadi')));
    await layout(`${tag} dialog batal spesifikasi`);
    await typeInto('Alasan (opsional)', 'Dicoba');
    await press('Batalkan Transaksi', true, true);
    await sleep(1200);
    ok(`${tag} spesifikasi: tersimpan dengan alasan teks`, (await txOf(other.id)).status === 'DIBATALKAN' && (await txOf(other.id)).cancelReason === 'Dicoba');

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
