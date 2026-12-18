// Log Q-378: perilaku varian build di browser. Metro harus dinyalakan dengan varian yang diuji (konfigurasi `app-pilot` /
// `app-uat` di .claude/launch.json, port 8081). Pakai: node varian-web-check.mjs pilot | uat
// - layar awal = Dashboard (bukan daftar Pratinjau), alamat halaman pratinjau diarahkan ke Dashboard;
// - tidak ada bagian "Pratinjau (bukan bagian aplikasi)" di halaman aplikasi;
// - Pengaturan Toko → Bantuan: baris versi; UAT: tekan lama → Pembanding UAT; pilot: tanpa Pembanding UAT.
import puppeteer from 'puppeteer-core';

const variant = process.argv[2];
if (variant !== 'pilot' && variant !== 'uat') {
  console.log('Pakai: node varian-web-check.mjs pilot | uat');
  process.exit(1);
}
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond || !info ? '' : ` (${info})`));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const tag = `${variant} ${mode}`;
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
  const open = async (path) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1200);
  };
  await open('/u01');
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);

  await open('/');
  ok(`${tag}: layar awal = Dashboard`, new URL(page.url()).pathname === '/u01' && (await text()).includes('Catat Transaksi'), page.url());
  for (const path of ['/k01', '/k05', '/u04', '/uji-printer']) {
    await open(path);
    ok(`${tag}: ${path} diarahkan ke Dashboard`, new URL(page.url()).pathname === '/u01', page.url());
  }
  for (const path of ['/u01', '/p01', '/t01', '/t12', '/t16', '/l01', '/y01']) {
    await open(path);
    ok(`${tag}: ${path} tanpa bagian Pratinjau`, !(await text()).includes('Pratinjau (bukan bagian aplikasi)'));
  }
  await open('/u02');
  const line = await page.evaluate(() => [...document.querySelectorAll('div')].find((d) => /^Versi aplikasi /.test(d.innerText) && !d.querySelector('div'))?.innerText ?? '');
  // UAT dan pilot hanya nomor versi, tanpa keterangan dalam kurung (Log Q-436)
  ok(`${tag}: baris versi aplikasi`, /^Versi aplikasi [\d.]+$/.test(line), line);
  // Tekan lama baris versi (pintu tersembunyi Pembanding UAT, hanya varian UAT)
  const box = await page.evaluate(() => {
    const el = [...document.querySelectorAll('div')].find((d) => /^Versi aplikasi /.test(d.innerText) && !d.querySelector('div'));
    el?.scrollIntoView({ block: 'center' });
    const r = el?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  if (box) {
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await sleep(1200);
    await page.mouse.up();
    await sleep(1500);
  }
  const path = new URL(page.url()).pathname;
  if (variant === 'uat') ok(`${tag}: tekan lama versi → Pembanding UAT`, path === '/uat' && (await text()).includes('Pembanding UAT'), page.url());
  else ok(`${tag}: tekan lama versi tidak membuka apa pun`, path === '/u02', page.url());
  await open('/uat');
  if (variant === 'uat') ok(`${tag}: /uat = Pembanding UAT`, new URL(page.url()).pathname === '/uat');
  else ok(`${tag}: /uat diarahkan ke Dashboard`, new URL(page.url()).pathname === '/u01', page.url());
  await ctx.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
