// Log Q-284: halaman Pembanding UAT + kolom isian cekung (Klasik). Memilih "Pembanding A: kolom cekung" → Tambah Produk
// Klasik dengan kolom cekung (bayangan dalam); "Versi sekarang" → rata; Modern selalu rata. Pakai: node q284-check.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const press = (label) =>
  page.evaluate((l) => {
    const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim().startsWith(l));
    all.at(-1)?.click();
    return all.length > 0;
  }, label);
// Bayangan dalam di kotak kolom Nama Produk
const nameShadow = () =>
  page.evaluate(() => {
    const input = document.querySelector('input[aria-label="Nama Produk"]');
    let el = input;
    while (el && !getComputedStyle(el).borderTopWidth.startsWith('2') && !parseFloat(getComputedStyle(el).borderTopWidth)) el = el.parentElement;
    return el ? getComputedStyle(el).boxShadow : null;
  });
for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  await sleep(800);
  ok(`@${w} daftar Pratinjau: tombol Pembanding UAT`, await press('Pembanding UAT'));
  await sleep(1000);
  const t = await page.evaluate(() => document.body.innerText);
  ok(`@${w} halaman Pembanding UAT: versi sekarang + pembanding per bagian`, t.includes('K-01d · Kolom isian') && t.includes('Pembanding A: kolom cekung') && t.includes('T-08') && t.includes('T-16'));
  await page.evaluate(checker);
  const res = await page.evaluate((n) => window.__layoutCheck(n), `uat @${w}`);
  ok(`tata letak ${res}`, res.endsWith(': OK'));
  if (w === 393) await page.screenshot({ path: 'shots/q284-uat.png', fullPage: true });
  await press('Pembanding A: kolom cekung');
  await sleep(1200);
  ok(`@${w} pembanding A → Tambah Produk Klasik, kolom cekung`, page.url().includes('/p04') && (await nameShadow())?.includes('inset'), String(await nameShadow()));
  await page.evaluate(checker);
  const res2 = await page.evaluate((n) => window.__layoutCheck(n), `p04 cekung @${w}`);
  ok(`tata letak ${res2}`, res2.endsWith(': OK'));
  await page.screenshot({ path: `shots/q284-cekung-${w}.png` });
  // Modern: tetap rata walau pilihan cekung
  await page.evaluate(() => localStorage.setItem('setting.tampilan', 'modern'));
  await page.goto(`${BASE}/p04`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  ok(`@${w} Modern tetap rata`, !(await nameShadow())?.includes('inset'), String(await nameShadow()));
  // Versi sekarang → rata lagi
  await page.goto(`${BASE}/uat`, { waitUntil: 'networkidle0' });
  await sleep(900);
  await press('Versi sekarang: kolom rata');
  await sleep(1200);
  ok(`@${w} versi sekarang → Klasik rata`, page.url().includes('/p04') && !(await nameShadow())?.includes('inset'), String(await nameShadow()));
  await page.screenshot({ path: `shots/q284-rata-${w}.png` });
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
