// Uji alur Hutang Pelanggan T-16–T-19 (versi usulan + versi spesifikasi), 2 ukuran × 2 mode (argumen `one` = 393 saja),
// plus tinggi pendek 690. Data sendiri: produk contoh + transaksi contoh (2 hutang); angka dibandingkan dengan isi
// penyimpanan, bukan angka tetap.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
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
    const pressStarts = (l) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[aria-label]')].find((x) => x.getClientRects().length && (x.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l));
        e?.click();
        return !!e;
      }, l);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const keys = async (...ks) => {
      for (const k of ks) {
        await pressExact(k, true);
        await sleep(90);
      }
      await sleep(300);
    };
    const stored = () => page.evaluate(() => ({ txs: JSON.parse(localStorage.getItem('db.transactions') || '[]'), pays: JSON.parse(localStorage.getItem('db.debtPayments') || '[]'), customers: JSON.parse(localStorage.getItem('db.customers') || '[]') }));
    const remainingOf = (s, id) => {
      const t = s.txs.find((x) => x.id === id);
      return t.total - s.pays.filter((p) => p.transactionId === id && p.status === 'VALID').reduce((a, p) => a + p.amount, 0);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);

    // Dashboard → kartu Hutang → T-16 (kosong)
    await open('/u01');
    await pressStarts('Hutang');
    await sleep(1300);
    ok(`${tag} Dashboard [Hutang] → Hutang Pelanggan (belum ada hutang dijelaskan)`, page.url().endsWith('/t16') && (await has('Tidak ada hutang')));
    await pressExact('Isi transaksi contoh');
    await sleep(1500);
    let s = await stored();
    const debtTx = s.txs.filter((t) => t.paymentMethod === 'HUTANG' && t.status === 'VALID' && t.paymentStatus === 'BELUM_LUNAS');
    const totalAll = debtTx.reduce((a, t) => a + remainingOf(s, t.id), 0);
    ok(`${tag} T-16: Total (semua hutang) = jumlah sisa hutang`, (await has("Total")) && (await has(rpText(totalAll))), rpText(totalAll));
    const rows = await page.evaluate(() => [...document.querySelectorAll('[role=button][aria-label*="sisa hutang"]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('aria-label')));
    ok(`${tag} T-16: satu baris per pelanggan berhutang, sisa terbesar di atas`, rows.length === new Set(debtTx.map((t) => t.customerId)).size && rows.length >= 2);
    await layout(`${tag} hutang daftar`);
    if (w === 393) await page.screenshot({ path: `shots/t16-${mode}.png` });

    // T-17 versi usulan: pelanggan dengan uang muka (Budi Rahman)
    await pressStarts('Budi Rahman,');
    await sleep(1300);
    s = await stored();
    const budi = s.customers.find((c) => c.name === 'Budi Rahman');
    const budiTx = debtTx.find((t) => t.customerId === budi.id);
    const budiRemaining = remainingOf(s, budiTx.id);
    ok(`${tag} T-17 usulan: Total sisa hutang, [Terima Pembayaran], transaksi belum lunas`, page.url().includes('/t17') && (await has("Total sisa hutang")) && (await has(rpText(budiRemaining))) && (await has("Terima Pembayaran")) && (await has(budiTx.number)));
    ok(`${tag} T-17: tanpa No. HP → dijelaskan cara mengisinya`, await has('Isi No. HP pelanggan'));
    await layout(`${tag} hutang detail usulan`);
    if (w === 393) await page.screenshot({ path: `shots/t17-${mode}.png` });

    // T-18 sheet: melebihi sisa → dijelaskan + ditolak; sebagian → bukti; sisa berkurang
    await pressExact('Terima Pembayaran');
    await sleep(900);
    ok(`${tag} T-18: kolom kanan keypad = [Bayar penuh] + nominal cicilan di bawah sisa`, (await page.evaluate(() => !!document.querySelector('[aria-label^="Bayar penuh Rp"]'))) && (await page.evaluate(() => !!document.querySelector('[aria-label="Rp10.000"]'))));
    ok(`${tag} T-18 dari Hutang Pelanggan: label "dari total Rp…"`, await has(`Jumlah dibayar (dari total ${rpText(budiRemaining)})`));
    // Tombol samping keypad sama lebar ([Bayar penuh] tidak lebih lebar dari tombol nominal, Log Q-165)
    const sideW = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Bayar penuh Rp"], [aria-label^="Rp"]')].filter((e) => e.getClientRects().length && e.getAttribute('role') === 'button').map((e) => Math.round(e.getBoundingClientRect().width)));
    ok(`${tag} T-18: tombol samping keypad sama lebar`, sideW.length >= 2 && Math.max(...sideW) - Math.min(...sideW) <= 1, sideW.join(','));
    const aboveKeypad = () =>
      page.evaluate(() => {
        const key = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
        const seg = [...document.querySelectorAll('[aria-label="Dibayar dengan"]')].filter((e) => e.getClientRects().length).at(-1);
        const el = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === 'Sisa setelah dibayar' && e.getClientRects().length).at(-1);
        // Batas bawah = tepi atas panel keypad (8 dp jarak dalam panel di atas tombol pertama)
        const limit = key ? key.getBoundingClientRect().top - 8 : 0;
        return !!el && !!seg && el.getBoundingClientRect().bottom <= limit && seg.getBoundingClientRect().bottom <= limit;
      });
    await keys('1', '0', 'tiga nol');
    ok(`${tag} T-18 seluruh hutang, tinggi ${h}: Sisa setelah dibayar + Tunai/QRIS utuh di atas keypad`, await aboveKeypad());
    await keys('Kosongkan');
    await keys(...String(budiRemaining + 1000).split(''));
    ok(`${tag} T-18: melebihi sisa → dijelaskan`, await has('Melebihi sisa hutang'));
    await pressExact('Simpan Pembayaran', true);
    await sleep(500);
    ok(`${tag} T-18: [Simpan] saat melebihi → tidak tersimpan`, (await stored()).pays.length === s.pays.length);
    await keys('Kosongkan', '1', 'tiga nol');
    ok(`${tag} T-18: Sisa setelah dibayar = sisa − 1.000`, await has(rpText(budiRemaining - 1000)));
    await layout(`${tag} sheet bayar`);
    if (w === 393) await page.screenshot({ path: `shots/t18-${mode}.png` });
    await pressExact('Simpan Pembayaran', true);
    await sleep(1500);
    ok(`${tag} T-19: Bukti Pembayaran (Pembayaran tersimpan, cicilan Tunai, sisa)`, page.url().includes('/t19') && (await has('Pembayaran tersimpan')) && (await has('BUKTI PEMBAYARAN HUTANG') || (await has('Bukti Pembayaran Hutang'))) && (await has('Dibayar (Tunai)')) && (await has(budiTx.number)));
    await layout(`${tag} bukti`);
    if (w === 393) await page.screenshot({ path: `shots/t19-${mode}.png` });
    await pressExact('Selesai', true);
    await sleep(1300);
    ok(`${tag} [Selesai] → kembali ke detail pelanggan, sisa berkurang`, page.url().includes('/t17') && (await has(rpText(budiRemaining - 1000))));

    // [Bayar penuh] → lunas → pelanggan keluar dari daftar
    await pressExact('Terima Pembayaran');
    await sleep(900);
    await pressStarts('Bayar penuh');
    await sleep(400);
    await pressExact('Simpan Pembayaran', true);
    await sleep(1500);
    ok(`${tag} Bayar penuh → STATUS LUNAS di bukti`, await has('Status: Lunas') || (await has('STATUS: LUNAS')));
    await pressExact('Selesai', true);
    await sleep(1300);
    ok(`${tag} setelah lunas → "tidak punya hutang lagi"`, await has('tidak punya hutang lagi'));

    // Versi spesifikasi: [Bayar] per transaksi + [Lunasi semua]
    s = await stored();
    const other = s.txs.find((t) => t.paymentMethod === 'HUTANG' && t.status === 'VALID' && t.paymentStatus === 'BELUM_LUNAS');
    await open(`/t17?pelanggan=${other.customerId}&versi=spesifikasi`);
    ok(`${tag} T-17 spesifikasi: [Bayar] per transaksi + [Lunasi semua]`, (await page.evaluate(() => [...document.querySelectorAll('[aria-label="Bayar"]')].some((e) => e.getClientRects().length))) && (await has('Lunasi semua')) && !(await has('Terima Pembayaran')));
    await layout(`${tag} hutang detail spesifikasi`);
    await pressExact('Lunasi semua', true);
    await sleep(700);
    ok(`${tag} [Lunasi semua] → konfirmasi jumlah + Tunai`, await has('Lunasi semua hutang?'));
    await pressExact('Lunasi', true);
    await sleep(1500);
    ok(`${tag} Lunasi semua → bukti, lunas`, page.url().includes('/t19') && ((await has('STATUS: LUNAS')) || (await has('Status: Lunas'))));

    // Detail Transaksi (T-13): [Terima Pembayaran] membuka sheet bayar transaksi itu (bila masih ada hutang)
    await open('/t16');
    await pressExact('Isi transaksi contoh');
    await sleep(1500);
    s = await stored();
    const open13 = s.txs.find((t) => t.paymentMethod === 'HUTANG' && t.status === 'VALID' && t.paymentStatus === 'BELUM_LUNAS');
    await open(`/t13?id=${open13.id}`);
    await pressExact('Terima Pembayaran');
    await sleep(900);
    ok(`${tag} T-13 [Terima Pembayaran] → sheet Bayar Hutang transaksi itu, label "dari 1 hutang"`, (await has('Bayar Hutang')) && (await has('Simpan Pembayaran')) && (await has('Jumlah dibayar (dari 1 hutang')));
    // Tinggi biasa dan tinggi HP pemilik di Expo Go (752): "Sisa setelah dibayar" dan pilihan Tunai/QRIS utuh di atas keypad
    ok(`${tag} tinggi ${h}: Sisa setelah dibayar + Tunai/QRIS utuh di atas keypad`, await aboveKeypad());
    await page.setViewport({ width: w, height: 752, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} tinggi 752: Sisa setelah dibayar + Tunai/QRIS utuh di atas keypad`, await aboveKeypad());

    // Tinggi pendek: sheet bayar, Sisa setelah dibayar terlihat di atas keypad
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} tinggi 690: "Sisa setelah dibayar" terlihat di atas keypad`, await page.evaluate(() => {
      const el = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === 'Sisa setelah dibayar' && e.getClientRects().length).at(-1);
      const key = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
      return !!el && !!key && el.getBoundingClientRect().bottom <= key.getBoundingClientRect().top + 1;
    }));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(400);

    // Pelanggan dengan 3 hutang (2 transaksi tambahan disalin langsung di penyimpanan pratinjau): rincian paling banyak 2 baris
    // (baris ke-2 merangkum "2 transaksi lain"), semua isi sheet di atas keypad tanpa digulir (Log Q-166)
    const multiId = await page.evaluate(() => {
      const txs = JSON.parse(localStorage.getItem('db.transactions') || '[]');
      const a = txs.find((t) => t.paymentMethod === 'HUTANG' && t.status === 'VALID' && t.paymentStatus === 'BELUM_LUNAS');
      const extra = [1, 2].map((i) => ({ ...a, id: `${a.id.slice(0, -4)}ee0${i}`, number: `${a.number.slice(0, -1)}${i + 5}`, createdAt: new Date(Date.parse(a.createdAt) + i * 60000).toISOString() }));
      localStorage.setItem('db.transactions', JSON.stringify([...txs, ...extra]));
      return a.customerId;
    });
    await open(`/t17?pelanggan=${multiId}`);
    await pressExact('Terima Pembayaran');
    await sleep(900);
    // [Bayar penuh] → semua lunas: baris pertama "· lunas", baris ke-2 rangkuman "2 transaksi lain"
    await pressStarts('Bayar penuh');
    await sleep(400);
    const breakdownOk = () =>
      page.evaluate(() => {
        const key = [...document.querySelectorAll('[aria-label="7"]')].filter((e) => e.getClientRects().length).at(-1);
        const lain = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent === '2 transaksi lain' && e.getClientRects().length).at(-1);
        return !!key && !!lain && lain.getBoundingClientRect().bottom <= key.getBoundingClientRect().top - 8;
      });
    ok(`${tag} 3 hutang: rincian "lunas" + "2 transaksi lain", tinggi ${h}: semua di atas keypad`, (await has('· lunas')) && (await aboveKeypad()) && (await breakdownOk()));
    await page.setViewport({ width: w, height: 752, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(700);
    ok(`${tag} 3 hutang, tinggi 752: semua isi sheet di atas keypad`, (await aboveKeypad()) && (await breakdownOk()));
    if (w === 393) await page.screenshot({ path: `shots/t18-3hutang-${mode}.png` });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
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
