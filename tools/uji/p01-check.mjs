// Cek P-01 Kelola Produk & Stok di 2 ukuran × 2 mode, semua keadaan.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultNavigationTimeout(180000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const layout = async (name) => {
  await page.evaluate(checker);
  out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
};
const text = () => page.evaluate(() => document.body.innerText.replace(/⁠/g, ''));
const ok = async (name, cond) => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}`);
const clickA11y = (label, role = 'button') =>
  page.evaluate(
    (l, r) => {
      const el = [...document.querySelectorAll(`[role=${r}]`)].find((e) => (e.getAttribute('aria-label') || '').startsWith(l));
      el?.click();
      return !!el;
    },
    label,
    role,
  );
const search = async (q) => {
  const h = await page.$('input[aria-label="Cari produk, nama atau barcode"]');
  await h.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  if (q) await h.type(q);
  await sleep(500);
};
const scrollList = (to) =>
  page.evaluate((pos) => {
    const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
    if (s) s.scrollTop = pos === 'end' ? s.scrollHeight : 0;
  }, to);

for (const [w, h] of [[393, 780], [360, 800]]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const mode of ['klasik', 'modern']) {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    // Sejak P-04 (30/10/2026) P-01 membaca data di HP; isi 13 produk contoh dulu bila masih kosong
    if (await page.evaluate(() => { const b = [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')); b?.click(); return !!b; })) await sleep(1000);
    const tag = `${mode} @${w}`;
    await layout(`${tag} berisi (atas)`);
    if (w === 393) await page.screenshot({ path: `shots/p01-${mode}-${w}-atas.png` });

    // Ujung daftar: kartu terakhir terlihat utuh di atas dasar layar; [Tambah] ada di header, bukan tombol melayang (Log Q-393)
    await scrollList('end');
    await sleep(800);
    await layout(`${tag} berisi (ujung)`);
    const endClear = await page.evaluate(() => {
      const add = [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === 'Tambah Produk');
      const last = [...document.querySelectorAll('[role=button]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Tepung Terigu')).pop();
      if (!add || !last) return `tombol Tambah ${!!add}, kartu terakhir ${!!last}`;
      const a = add.getBoundingClientRect();
      const l = last.getBoundingClientRect();
      if (a.top > 120) return `Tambah tidak di header (atas ${Math.round(a.top)})`;
      return l.bottom <= innerHeight ? 'OK' : `kartu terakhir keluar layar (bawah ${Math.round(l.bottom)})`;
    });
    out.push(`${endClear === 'OK' ? 'OK   ' : 'GAGAL'} ${tag} [Tambah] di header, kartu terakhir utuh ${endClear === 'OK' ? '' : endClear}`);
    if (w === 393) await page.screenshot({ path: `shots/p01-${mode}-${w}-ujung.png` });
    await scrollList('top');

    // Cari "kopi" → 2 produk; tanpa hasil
    await search('kopi');
    const t1 = await text();
    await ok(`${tag} cari "kopi" → 2 produk`, t1.includes('2 produk cocok dengan “kopi”') && t1.includes('Kopi ABC Susu') && !t1.includes('Gula Pasir'));
    await layout(`${tag} cari kopi`);
    await search('8991002');
    await ok(`${tag} cari barcode → Kopi ABC Susu`, (await text()).includes('1 produk cocok'));
    await search('sabun mandi');
    await ok(`${tag} tanpa hasil → pesan`, (await text()).includes('Produk tidak ditemukan'));
    await layout(`${tag} tanpa hasil`);
    if (w === 393) await page.screenshot({ path: `shots/p01-${mode}-${w}-tanpa-hasil.png` });
    await clickA11y('Hapus ketikan pencarian');
    await sleep(400);
    await ok(`${tag} [Hapus ketikan pencarian] → semua lagi`, (await text()).includes('13 produk, urut nama'));

    // Action sheet
    await clickA11y('Gula Pasir');
    await sleep(700);
    const t2 = await text();
    await ok(`${tag} tekan kartu → action sheet Edit/Hapus`, t2.includes('Edit Produk') && t2.includes('Hapus Produk'));
    await layout(`${tag} action sheet`);
    await clickA11y('Batal');
    await sleep(500);

    // Tab Stok Menipis → toast
    await clickA11y('Stok Menipis', 'radio') || (await clickA11y('Stok Menipis', 'tab')) || (await clickA11y('Stok Menipis'));
    await sleep(500);
    // Isi tab Stok Menipis sudah jadi (P-03) dan diuji lengkap di p03-check; di sini cukup tab berpindah
    await ok(`${tag} tab Stok Menipis (6) terbuka`, (await page.evaluate((s) => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith(s)), "Stok Menipis, 6 produk")) && (await page.evaluate(() => [...document.querySelectorAll('[role=tab],[role=radio]')].some((e) => (e.getAttribute('aria-label') || e.textContent || '').includes('Stok Menipis') && (e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-checked') === 'true')))));

    // Keadaan kosong lewat Pratinjau
    await scrollList('end');
    await sleep(500);
    await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Keadaan contoh'))?.click());
    await sleep(700);
    await page.evaluate(() => [...document.querySelectorAll('[role=radio],[role=button],[role=menuitem]')].find((e) => (e.innerText || '').includes('Belum ada produk') && (e.innerText || '').includes('Toko baru'))?.click());
    await sleep(800);
    await scrollList('top');
    const t3 = await text();
    await ok(`${tag} keadaan kosong → "Belum ada produk" + tombol, tanpa FAB`, t3.includes('Belum ada produk') && !(await page.evaluate(() => [...document.querySelectorAll('[role=button]')].some((e) => e.getAttribute('aria-label') === 'Tambah Produk' && getComputedStyle(e).position === 'absolute'))));
    await layout(`${tag} kosong`);
    if (w === 393) await page.screenshot({ path: `shots/p01-${mode}-${w}-kosong.png` });
  }
}
console.log(out.join('\n'));
await browser.close();
