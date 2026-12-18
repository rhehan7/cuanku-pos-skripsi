// Log Q-290, Q-361: Pengaturan Toko → Getar saat menekan (Mati/Lemah/Sedang/Kuat), 393 & 360 × Klasik & Modern: tampil,
// bawaan Klasik Kuat / Modern Mati, memilih tersimpan + pesan, ganti tampilan → getar ke bawaan tampilan baru (pengaturan
// lain tetap) + pesan. Pakai: node q290-check.mjs → shots/q290-*.png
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
for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    const radios = () => page.evaluate(() => [...document.querySelectorAll('[role=radiogroup][aria-label="Getar saat menekan"] [role=radio]')].map((e) => ({ label: (e.getAttribute('aria-label') || e.innerText).split(',')[0].trim(), checked: e.getAttribute('aria-checked') === 'true' })));
    // Kolom pilihan ▼ (Pengaturan Toko ringkas, Log Q-307): nilai terpilih di label kolom, pilihan di lembar yang dibuka kolom itu
    const fieldValue = () => page.evaluate(() => [...document.querySelectorAll('[aria-label^="Getar saat menekan:"]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label') || '');
    const openSheet = async () => {
      await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Getar saat menekan:"]')].find((e) => e.getClientRects().length)?.click());
      await sleep(700);
    };
    const def = mode === 'klasik' ? 'Kuat' : 'Mati';
    ok(`${tag} kolom pilihan menampilkan bawaan ${def}`, (await fieldValue()) === `Getar saat menekan: ${def}`, await fieldValue());
    await openSheet();
    const r = await radios();
    ok(`${tag} 4 pilihan, bawaan ${def}`, r.length === 4 && r.find((x) => x.checked)?.label.startsWith(def), JSON.stringify(r));
    await page.evaluate(checker);
    const res = await page.evaluate((n) => window.__layoutCheck(n), `getar ${tag}`);
    ok(`tata letak ${res}`, res.endsWith(': OK'));
    if (w === 393) await page.screenshot({ path: `shots/q290-${mode}.png` });
    await page.evaluate(() => [...document.querySelectorAll('[role=radiogroup][aria-label="Getar saat menekan"] [role=radio]')].find((e) => (e.getAttribute('aria-label') || e.innerText).startsWith('Sedang'))?.click());
    await sleep(700);
    const saved = await page.evaluate(() => localStorage.getItem('setting.getar'));
    const toast = (await page.evaluate(() => document.body.innerText)).includes('Getar saat menekan: Sedang.');
    ok(`${tag} pilih Sedang → tersimpan + pesan`, saved === 'sedang' && toast, `${saved} ${toast}`);
    await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    ok(`${tag} dibuka lagi: Sedang tetap terpilih`, (await fieldValue()) === 'Getar saat menekan: Sedang', await fieldValue());

    // Ganti tampilan → getar ke bawaan tampilan baru (Klasik Kuat, Modern Mati), pengaturan lain tetap (Log Q-361)
    const otherSettings = () =>
      page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith('setting.') && k !== 'setting.getar' && k !== 'setting.tampilan').sort().map((k) => [k, localStorage.getItem(k)])));
    const before = await otherSettings();
    const next = mode === 'klasik' ? 'Modern' : 'Klasik';
    const nextDef = next === 'Klasik' ? 'Kuat' : 'Mati';
    await page.evaluate((n) => [...document.querySelectorAll('[role=radiogroup][aria-label="Tampilan"] [role=radio]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(n))?.click(), next);
    await sleep(900);
    const body = await page.evaluate(() => document.body.innerText);
    ok(`${tag} ganti ke ${next} → getar ${nextDef} tersimpan`, (await page.evaluate(() => localStorage.getItem('setting.getar'))) === nextDef.toLowerCase());
    ok(`${tag} ganti ke ${next} → kolom menampilkan ${nextDef}`, (await fieldValue()) === `Getar saat menekan: ${nextDef}`, await fieldValue());
    ok(`${tag} ganti ke ${next} → pesan menyebut getar`, body.includes(`Tampilan diganti ke ${next}. Getar saat menekan: ${nextDef}.`));
    ok(`${tag} ganti ke ${next} → pengaturan lain tetap`, (await otherSettings()) === before, `${before} → ${await otherSettings()}`);
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
