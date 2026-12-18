// Laporan dengan periode Loyalitas aktif (Log Q-234–Q-236), 393 & 360 × Klasik & Modern: pilihan [Periode aktif] tampil
// dan memakai rentang periode itu; Ringkasan "Uang toko sekarang" = laci + QRIS; Rincian Uang Masuk punya kartu "Semua uang
// masuk". Tanpa periode aktif, pilihan itu tidak ada. Pakai: node laporan-periode-check.mjs (gambar di shots/q236-*).
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (label, cond, extra = '') => {
  if (!cond) fails.push(label);
  console.log(`${cond ? 'OK   ' : 'GAGAL'} ${label}${extra ? ` (${extra})` : ''}`);
};
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    const press = (l) =>
      page.evaluate((l) => {
        const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith(l));
        all.at(-1)?.click();
        return all.length > 0;
      }, l);
    const layout = async (name) => {
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), name);
      ok(`tata letak ${res}`, res.endsWith(': OK'));
    };
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(800);
    await press('Isi 13 produk contoh');
    await sleep(800);
    await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
    await sleep(800);
    await press('Isi transaksi contoh');
    await sleep(1500);

    // Tanpa periode Loyalitas: tidak ada pilihan Periode aktif
    await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    let t = await text();
    ok(`${tag} tanpa periode aktif: pilihan [Periode aktif] tidak ada`, !t.includes('Periode aktif') && !t.includes('\nPeriode\n'));
    ok(`${tag} Ringkasan: "Uang toko sekarang" + rincian laci & QRIS`, t.includes('Uang toko sekarang') && t.includes('Di laci ') && t.includes('Saldo QRIS Rp'));

    // Periode aktif: mulai 10 hari lalu, selesai ±1 tahun lagi
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 10);
    const end = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() - 11);
    await page.evaluate((p) => localStorage.setItem('db.loyaltyPeriods', JSON.stringify([p])), { id: 'p1', name: 'Periode Uji 2026/2027', start: key(start), end: key(end) });
    await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    // Modern: [Periode aktif] ada di lembar kalender (Log Q-269); Klasik: chip langsung
    if (mode === 'modern') {
      ok(`${tag} tombol kalender menyebut periode aktif`, await press('Periode aktif atau pilih tanggal'));
      await sleep(700);
    }
    const picked = await page.evaluate(() => {
      const all = [...document.querySelectorAll('[role=radio]')].filter((e) => e.getClientRects().length && (e.innerText || '').trim().startsWith('Periode aktif'));
      all.at(-1)?.click();
      return all.length > 0;
    });
    ok(`${tag} periode aktif: pilihan tampil`, picked);
    await sleep(1000);
    t = await text();
    ok(`${tag} Periode aktif → nama + rentang periode`, page.url().includes('p=periode-aktif') && t.includes('Periode Uji 2026/2027. Dari tanggal'));
    await layout(`l01 periode aktif ${tag}`);
    await page.screenshot({ path: `shots/q236-l01-${mode}-${w}.png` });
    // Rincian Uang Masuk ikut periode aktif + kartu Semua uang masuk
    await press('Rincian uang masuk');
    await sleep(1200);
    t = await text();
    ok(`${tag} Rincian Uang Masuk: periode aktif terbawa + kartu "Semua uang masuk" + Total`, page.url().includes('p=periode-aktif') && t.includes('Semua uang masuk') && t.includes('Total uang masuk'));
    await layout(`l05 periode aktif ${tag}`);
    await page.screenshot({ path: `shots/q234-l05-${mode}-${w}.png` });
    // [Lihat transaksi] → Riwayat dengan Periode Aktif juga (Log Q-279; sebelumnya periode pilihan bertanggal sama)
    await press('Lihat transaksi');
    await sleep(1200);
    t = await text();
    ok(`${tag} Lihat transaksi → Riwayat Periode Aktif + nama dan rentang periode`, page.url().includes('periode=periode-aktif') && t.includes('Periode Uji 2026/2027. Dari tanggal'), page.url());
    if (mode === 'klasik') ok(`${tag} Riwayat: tombol Periode menyebut Periode Aktif`, t.includes('Periode Aktif'));

    // Riwayat (Log Q-279): pilihan [Periode Aktif] di antara Bulan Ini dan Pilih Periode; memilihnya = rentang periode
    await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    await press(mode === 'klasik' ? 'Periode' : 'Filter');
    await sleep(800);
    const radios = await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].filter((e) => e.getClientRects().length).map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim()));
    const iActive = radios.indexOf('Periode Aktif');
    ok(`${tag} Riwayat: [Periode Aktif] setelah Bulan Ini, sebelum Pilih Sendiri`, iActive > 0 && radios[iActive - 1] === 'Bulan Ini' && !!radios[iActive + 1]?.startsWith('Pilih Sendiri'), radios.join(' | '));
    await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim() === 'Periode Aktif').at(-1)?.click());
    await sleep(800);
    if (mode === 'modern') {
      await layout(`t12 lembar filter periode aktif ${tag}`);
      await press('Tampilkan');
      await sleep(1000);
    }
    t = await text();
    ok(`${tag} Riwayat: Periode Aktif → nama + rentang periode`, t.includes('Periode Uji 2026/2027. Dari tanggal'));
    await layout(`t12 periode aktif ${tag}`);
    await page.screenshot({ path: `shots/q279-t12-${mode}-${w}.png` });
    // Periode sudah selesai → pilihan Periode Aktif tidak ada
    await page.evaluate((p) => localStorage.setItem('db.loyaltyPeriods', JSON.stringify([p])), { id: 'p1', name: 'Periode Uji', start: key(new Date(now.getFullYear() - 1, 0, 1)), end: key(new Date(now.getFullYear() - 1, 11, 31)) });
    await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    await press(mode === 'klasik' ? 'Periode' : 'Filter');
    await sleep(800);
    ok(`${tag} Riwayat tanpa periode Aktif: pilihan Periode Aktif tidak ada`, !(await text()).includes('Periode Aktif'));
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `\n${fails.length} GAGAL` : '\nSemua OK');
