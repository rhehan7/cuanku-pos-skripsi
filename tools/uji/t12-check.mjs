// Uji alur T-12 Riwayat Transaksi (versi usulan + versi spesifikasi), 2 ukuran × 2 mode (argumen `one` = 393 saja),
// plus tinggi pendek 690. Data sendiri: produk contoh + transaksi contoh (alat pratinjau di halaman Riwayat); angka
// dibandingkan dengan isi penyimpanan, bukan angka tetap.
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
    // Baris transaksi yang tampil (aria-label dimulai jam/tanggal)
    const rows = () => page.evaluate(() => [...document.querySelectorAll('[role=button][aria-label*="TRX-"]')].filter((e) => e.getClientRects().length).map((e) => e.getAttribute('aria-label').replace(/\u2060/g, '')));
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]'));
    const localDay = (iso, offset = 0) => {
      const d = new Date(iso);
      const n = new Date();
      const day = new Date(n.getFullYear(), n.getMonth(), n.getDate() - offset);
      return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth() && d.getDate() === day.getDate();
    };
    const type = async (label, value) => {
      await page.evaluate((label) => {
        const i = [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === label && e.getClientRects().length);
        i?.focus();
      }, label);
      await page.keyboard.down('Control');
      await page.keyboard.press('KeyA');
      await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      if (value) await page.keyboard.type(value);
      await sleep(600);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);

    // Dari Catat Transaksi → [Riwayat]
    await open('/u01');
    await pressExact('Catat Transaksi');
    await sleep(1300);
    await pressExact('Riwayat Transaksi');
    await sleep(1300);
    ok(`${tag} [Riwayat] di Catat Transaksi → Riwayat Transaksi versi spesifikasi (pilihan pemilik)`, page.url().endsWith('/t12') && (await has('Belum ada transaksi di periode ini.')) && !(await has('transaksi · Rp')));
    await pressExact('Isi transaksi contoh');
    await sleep(1500);
    const all = await stored();
    const todays = all.filter((t) => localDay(t.createdAt));
    ok(`${tag} transaksi contoh tersimpan (${all.length})`, all.length >= 8 && todays.length >= 3);

    // Versi usulan (pembanding UAT): ringkasan = jumlah + total sah hari ini, dikelompokkan per hari
    await open('/t12?versi=usulan');
    const validToday = todays.filter((t) => t.status === 'VALID');
    const sumToday = validToday.reduce((s, t) => s + t.total, 0);
    ok(`${tag} usulan: ringkasan "n transaksi · Rp…" hari ini`, await has(`${validToday.length} transaksi · Rp${sumToday.toLocaleString('id-ID')}`));
    ok(`${tag} usulan: judul "Hari ini · …", baris hari ini terbaru di atas`, (await has('Hari ini · ')) && (await rows()).length === todays.length && (await rows())[0].includes(todays.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0].number));
    ok(`${tag} usulan: badge QRIS & Hutang · Belum lunas`, (await has('QRIS')) && (await has('Hutang · Belum lunas')));
    // Label rata kanan: tepi kanannya sejajar tepi kanan total di baris yang sama
    ok(`${tag} usulan: label rata kanan di bawah total`, await page.evaluate(() => {
      const row = [...document.querySelectorAll('[role=button][aria-label*="QRIS"]')].find((e) => e.getClientRects().length);
      if (!row) return false;
      const leaves = [...row.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.getClientRects().length);
      const total = leaves.find((e) => /^Rp/.test(e.textContent.replace(/⁠/g, '')))?.getBoundingClientRect();
      const badge = leaves.find((e) => e.textContent === 'QRIS')?.parentElement?.getBoundingClientRect();
      return !!total && !!badge && Math.abs(total.right - badge.right) <= 2;
    }));
    await layout(`${tag} riwayat usulan`);
    if (w === 393) await page.screenshot({ path: `shots/t12-${mode}.png` });

    // Kemarin: ada yang dibatalkan (dicoret) dan ringkasan tanpa yang dibatalkan
    await pressExact('Kemarin');
    await sleep(600);
    const yday = all.filter((t) => localDay(t.createdAt, 1));
    const ydayValid = yday.filter((t) => t.status === 'VALID');
    ok(`${tag} usulan: Kemarin → judul "Kemarin · …", ringkasan tanpa yang dibatalkan, label Dibatalkan`, (await has('Kemarin · ')) && (await rows()).length === yday.length && (await has(`${ydayValid.length} transaksi · Rp${ydayValid.reduce((s, t) => s + t.total, 0).toLocaleString('id-ID')}`)) && (await has('Dibatalkan')));
    await pressExact('7 hari');
    await sleep(600);
    ok(`${tag} usulan: 7 hari → beberapa judul hari`, (await page.evaluate(() => (document.body.innerText.match(/2026\n/g) || []).length)) >= 2 || (await rows()).length > todays.length);
    await pressExact('Belum lunas');
    await sleep(600);
    ok(`${tag} usulan: Belum lunas → hanya hutang belum lunas`, (await rows()).length > 0 && (await rows()).every((r) => r.includes('Hutang · Belum lunas')));
    await pressExact('Dibatalkan');
    await sleep(600);
    ok(`${tag} usulan: Dibatalkan → hanya yang dibatalkan, ringkasan "n transaksi dibatalkan"`, (await rows()).length === all.filter((t) => t.status === 'DIBATALKAN').length && (await has('transaksi dibatalkan')));
    await pressExact('Semua');
    await sleep(400);
    await type('Cari nama pelanggan atau nomor transaksi', 'budi');
    ok(`${tag} usulan: cari "budi" (7 hari) → hanya Budi`, (await rows()).length > 0 && (await rows()).every((r) => r.includes('Budi')));
    await type('Cari nama pelanggan atau nomor transaksi', 'zzz');
    ok(`${tag} usulan: tidak cocok → dijelaskan`, await has('Tidak ada transaksi yang cocok dengan pencarian.'));
    await type('Cari nama pelanggan atau nomor transaksi', '');

    // Tekan baris → nota transaksi itu (dari Riwayat: tanpa "Tersimpan"/[Selesai]); Kembali → Riwayat dengan filter tetap
    const first = (await rows())[0];
    await page.evaluate((l) => [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label')?.replace(/\u2060/g, '') === l)?.click(), first);
    await sleep(1300);
    ok(`${tag} tekan baris → Detail Transaksi (T-13)`, page.url().includes('/t13') && (await has('Detail Transaksi')));
    await pressExact('Kembali');
    await sleep(1200);
    ok(`${tag} Kembali → Riwayat, periode 7 hari tetap`, page.url().includes('/t12?versi=usulan') && (await page.evaluate(() => document.querySelector('[aria-label="7 hari"]')?.getAttribute('aria-checked'))) === 'true');

    // Tinggi pendek
    await page.setViewport({ width: w, height: 690, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(600);
    ok(`${tag} tinggi 690: ringkasan + minimal 1 baris terlihat`, await page.evaluate(() => {
      const r = [...document.querySelectorAll('[role=button][aria-label*="TRX-"]')].find((e) => e.getClientRects().length)?.getBoundingClientRect();
      return !!r && r.top < window.innerHeight - 40;
    }));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(400);

    // Versi spesifikasi (revisi Q-150): dikelompokkan per hari; Klasik = dropdown ringkas, Modern = tombol filter → sheet
    await open('/t12');
    ok(`${tag} spesifikasi: judul hari + baris "jam  TRX-…"`, (await has('Hari ini · ')) && (await rows()).length === todays.length && /^\d\d:\d\d, TRX-/.test((await rows())[0] ?? ''), (await rows())[0]);
    ok(`${tag} spesifikasi: judul hari berpita warna`, await page.evaluate(() => {
      const h = [...document.querySelectorAll('[role=heading]')].find((e) => e.innerText.includes('Hari ini ·'));
      return !!h && getComputedStyle(h).backgroundColor !== 'rgba(0, 0, 0, 0)';
    }));
    await layout(`${tag} riwayat spesifikasi`);
    if (w === 393) await page.screenshot({ path: `shots/t12-${mode}-spesifikasi.png` });
    if (mode === 'klasik') {
      // Klasik: [Periode ▼] + [Saring ▼] sebaris (Log Q-267 a); Status, Cara bayar, Pembayaran di lembar Saring
      ok(
        `${tag} spesifikasi Klasik: [Periode ▼] + [Saring ▼], tanpa tombol filter`,
        (await page.evaluate(() => !!document.querySelector('[aria-label="Periode: Hari Ini"]'))) &&
          (await pressExact('Saring: status, cara bayar, pembayaran')) &&
          !(await page.evaluate(() => !!document.querySelector('[aria-label^="Filter"]'))),
      );
      await sleep(800);
      await pressExact('QRIS', true);
      await sleep(500);
      const qrisCount = all.filter((t) => localDay(t.createdAt) && t.paymentMethod === 'QRIS').length;
      await pressExact(`Tampilkan ${qrisCount} transaksi`, true);
      await sleep(800);
      ok(`${tag} spesifikasi Klasik: pilih QRIS → hanya QRIS, tombol "Saring (1)"`, (await rows()).length > 0 && (await rows()).every((r) => r.includes('QRIS')) && (await page.evaluate(() => !!document.querySelector('[aria-label="Saring, 1 aktif"]'))));
      if (w === 393) await page.screenshot({ path: `shots/t12-${mode}-spesifikasi-aktif.png` });
      ok(`${tag} spesifikasi Klasik: ada filter aktif → [Atur Ulang] di header → semua kembali, tombolnya hilang`, (await pressExact('Atur ulang filter')) && (await sleep(700), (await rows()).length === todays.length) && !(await page.evaluate(() => [...document.querySelectorAll('[aria-label="Atur ulang filter"]')].some((e) => e.getClientRects().length))));
    } else {
      ok(`${tag} spesifikasi Modern: tombol filter di samping cari, tanpa dropdown`, (await pressExact('Filter')) && !(await page.evaluate(() => !!document.querySelector('[aria-label^="Cara bayar: "]'))));
      await sleep(800);
      await pressExact('QRIS', true);
      await sleep(500);
      const qrisCount = all.filter((t) => localDay(t.createdAt) && t.paymentMethod === 'QRIS').length;
      ok(`${tag} spesifikasi Modern: sheet → tombol "Tampilkan ${qrisCount} transaksi" ikut berubah, daftar belum berubah`, (await has(`Tampilkan ${qrisCount} transaksi`)) && (await rows()).length === todays.length);
      await layout(`${tag} sheet filter`);
      if (w === 393) await page.screenshot({ path: `shots/t12-${mode}-sheet.png` });
      await pressExact(`Tampilkan ${qrisCount} transaksi`, true);
      await sleep(800);
      ok(`${tag} spesifikasi Modern: Tampilkan → hanya QRIS, tombol filter "1 aktif"`, (await rows()).length === qrisCount && (await rows()).every((r) => r.includes('QRIS')) && (await page.evaluate(() => !!document.querySelector('[aria-label="Filter, 1 aktif"]'))));
      await pressExact('Filter, 1 aktif');
      await sleep(800);
      await pressExact('Atur Ulang', true);
      await sleep(400);
      await pressExact(`Tampilkan ${todays.length} transaksi`, true);
      await sleep(800);
      ok(`${tag} spesifikasi Modern: Atur Ulang → semua kembali`, (await rows()).length === todays.length && (await page.evaluate(() => !!document.querySelector('[aria-label="Filter"]'))));
    }

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();
