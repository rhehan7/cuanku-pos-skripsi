// Uji alur T-13 Detail Transaksi (versi usulan + versi spesifikasi), 2 ukuran × 2 mode (argumen `one` = 393 saja),
// plus tinggi pendek 690. Data sendiri: produk contoh + transaksi contoh; angka dibandingkan dengan isi penyimpanan.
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
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const onScreen = (label) =>
      page.evaluate((label) => {
        const e = [...document.querySelectorAll('[aria-label]')].filter((x) => x.getClientRects().length && (x.getAttribute('aria-label') || '').replace(/\u2060/g, '') === label).at(-1);
        if (!e) return false;
        const r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight + 1;
      }, label);
    const stored = () => page.evaluate(() => ({ txs: JSON.parse(localStorage.getItem('db.transactions') || '[]'), pays: JSON.parse(localStorage.getItem('db.debtPayments') || '[]') }));

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);
    await open('/t13');
    ok(`${tag} belum ada transaksi → dijelaskan + [Buka Catat Transaksi]`, (await has('Belum ada transaksi tersimpan')) && (await onScreen('Buka Catat Transaksi')));
    await open('/t12');
    await pressExact('Isi transaksi contoh');
    await sleep(1500);
    const { txs, pays } = await stored();
    const debt = txs.find((t) => t.paymentMethod === 'HUTANG' && pays.some((p) => p.transactionId === t.id));
    const dp = pays.find((p) => p.transactionId === debt.id);

    // Dari baris Riwayat (hutang hari ini) → Detail versi usulan
    await page.evaluate((num) => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').includes(num))?.click(), debt.number);
    await sleep(1300);
    ok(`${tag} baris Riwayat → Detail Transaksi`, page.url().includes('/t13') && page.url().includes(debt.id) && (await has(debt.number)));
    ok(`${tag} usulan: tanpa "● Valid", badge Hutang · Belum lunas`, !(await has('● Valid')) && (await has('Hutang · Belum lunas')));
    ok(`${tag} usulan: item "Nama · jumlah", Total, Cara bayar Hutang`, (await has(`${debt.items[0].productName} · `)) && (await has(rpText(debt.total))) && (await has('Cara bayar')));
    ok(`${tag} usulan: riwayat pembayaran DP + Sisa hutang = Total − DP`, (await has('DP (Tunai)')) && (await has(rpText(debt.total - dp.amount))));
    ok(`${tag} usulan: HPP & Keuntungan tersembunyi`, !(await has('Keuntungan')) && (await has('Untuk pemilik')));
    await layout(`${tag} detail usulan`);
    if (w === 393) await page.screenshot({ path: `shots/t13-${mode}.png` });
    // Pembuka bagian ExpandToggle (Log Q-449): Modern = baris berlabel nama bagian (status dibuka dibacakan terpisah);
    // Klasik = tombol [Tampilkan] berlabel "nama bagian. Tampilkan"
    await pressExact(mode === 'klasik' ? 'Bagian untuk pemilik: HPP dan keuntungan. Tampilkan' : 'Bagian untuk pemilik: HPP dan keuntungan');
    await sleep(500);
    ok(`${tag} usulan: [Tampilkan] → HPP & Keuntungan sesuai simpanan`, (await has('HPP')) && (await has(rpText(debt.totalHpp))) && (await has(rpText(debt.profit))));
    // Status printer + [Bagikan] [Cetak] menempel di bawah layar (Log Q-159); Edit/Batalkan di dalam isi, bukan di bawah tetap
    ok(`${tag} usulan: [Bagikan] [Cetak] menempel di bawah, utuh`, (await onScreen('Bagikan')) && (await onScreen('Cetak')) && (await page.evaluate(() => {
      const b = [...document.querySelectorAll('[aria-label="Bagikan"]')].filter((e) => e.getClientRects().length).at(-1)?.getBoundingClientRect();
      return !!b && window.innerHeight - b.bottom < 60;
    })));
    await pressExact('Terima Pembayaran');
    await sleep(800);
    ok(`${tag} [Terima Pembayaran] → sheet Bayar Hutang (T-18)`, (await has('Bayar Hutang')) && (await has('Simpan Pembayaran')));
    await pressExact('Tutup', true);
    await sleep(600);
    await pressExact('Batalkan Transaksi');
    await sleep(500);
    ok(`${tag} [Batalkan Transaksi] → dialog Batalkan Transaksi? (T-15)`, await has('Batalkan Transaksi?'));
    await pressExact('Kembali', true);
    await sleep(500);

    // [Bagikan] → nota transaksi ini dibuka dan langsung dibagikan (di web: dijelaskan)
    await pressExact('Bagikan');
    await sleep(1800);
    ok(`${tag} [Bagikan] → nota transaksi ini + langsung dibagikan (web: dijelaskan)`, page.url().includes('/t10') && page.url().includes(debt.id) && (await has('Bagikan nota hanya bisa di HP.')) && !(await has('Tersimpan ·')));
    await pressExact('Kembali');
    await sleep(1200);
    ok(`${tag} Kembali dari nota → Detail`, page.url().includes('/t13'));

    // Tinggi pendek: [Bagikan] [Cetak] tetap utuh (menempel di bawah)
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(600);
    ok(`${tag} tinggi 690: [Bagikan] [Cetak] utuh`, (await onScreen('Bagikan')) && (await onScreen('Cetak')));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(400);

    // Transaksi dibatalkan: tanpa Edit/Batalkan, alasan tampil
    const cancelled = txs.find((t) => t.status === 'DIBATALKAN');
    await open(`/t13?id=${cancelled.id}`);
    ok(`${tag} dibatalkan: badge, alasan, tanpa [Edit]/[Batalkan]`, (await has('Dibatalkan')) && (await has('Alasan: Contoh: salah input')) && !(await onScreen('Edit Transaksi')) && !(await onScreen('Batalkan Transaksi')));

    // Versi spesifikasi
    await open(`/t13?id=${debt.id}&versi=spesifikasi`);
    ok(`${tag} spesifikasi: "● Valid", Status: Belum lunas, HPP & Keuntungan terbuka`, (await has('● Valid')) && (await has('Status: Belum lunas')) && (await has('Keuntungan')));
    ok(`${tag} spesifikasi: [Sambungkan] [Cetak] [Bagikan] + [Edit] [Batalkan] di bawah`, (await onScreen('Sambungkan printer')) && (await onScreen('Cetak')) && (await onScreen('Bagikan')) && (await onScreen('Edit Transaksi')) && (await onScreen('Batalkan Transaksi')));
    await layout(`${tag} detail spesifikasi`);
    if (w === 393) await page.screenshot({ path: `shots/t13-${mode}-spesifikasi.png` });

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
