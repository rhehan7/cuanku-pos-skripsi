// Ukur waktu buka halaman dari daftar Pratinjau: ketuk entri → judul halaman tujuan tampil (2 frame setelahnya).
// Prosesor diperlambat 6× (CDP) supaya lebih mirip HP. Pakai: node nav-time.mjs <label-hasil>
import puppeteer from 'puppeteer-core';

const label = process.argv[2] ?? 'hasil';
const BASE = process.env.BASE ?? 'http://localhost:8081';
const ROUNDS = 7;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
page.on('dialog', (d) => d.accept());
// Kait DevTools React palsu: menghitung setiap commit (layar digambar ulang)
await page.evaluateOnNewDocument(() => {
  window.__commits = 0;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { isDisabled: false, supportsFiber: true, renderers: new Map(), inject: () => 1, onCommitFiberRoot: () => { window.__commits++; }, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {}, checkDCE: () => {} };
});
const cdp = await page.createCDPSession();

await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.setItem('setting.tampilan', 'klasik'));
// Data contoh di HP (P-01 berisi 13 produk), supaya halaman produk diukur dalam keadaan berisi
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(1200);
await page.evaluate(() => { const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop(); if (s) s.scrollTop = s.scrollHeight; });
await sleep(300);
await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
await sleep(800);
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
await sleep(1500);

const titles = await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label')).filter((l) => l && !l.startsWith('Klasik') && !l.startsWith('Modern') && !['Normal', 'Besar', 'Sangat besar'].some((x) => l.startsWith(x))));

// SKIP=teks: lewati entri yang judulnya memuat teks itu (untuk membandingkan daftar yang sama)
if (process.env.SKIP) titles.splice(0, titles.length, ...titles.filter((t) => !t.includes(process.env.SKIP)));
// ONLY=a|b: hanya entri yang judulnya memuat salah satu teks itu
if (process.env.ONLY) titles.splice(0, titles.length, ...titles.filter((t) => process.env.ONLY.split('|').some((o) => t.includes(o))));
const results = {};
for (let round = 0; round < ROUNDS; round++) {
  for (const t of titles) {
    // Mulai dari daftar Pratinjau yang baru dimuat (tanpa perlambatan), lalu perlambat prosesor hanya saat mengukur
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    try {
      await page.waitForFunction(() => document.body.innerText.includes('Pratinjau desain') && document.body.innerText.includes('Fondasi visual'), { timeout: 20000 });
    } catch {
      console.error(`daftar Pratinjau tidak tampil sebelum "${t}" (alamat ${page.url()}): ${(await page.evaluate(() => document.body.innerText)).slice(0, 200)}`);
      throw new Error('berhenti');
    }
    await sleep(500);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    // Klik entri lalu tunggu judul halaman tujuan (role=heading, bukan "Pratinjau desain") terlihat + 2 frame
    // Ketuk entri lalu ukur sampai halaman selesai digambar: perubahan tampilan (DOM) terakhir sebelum 400 ms tanpa
    // perubahan. Juga hitung "commit" React (berapa kali layar digambar ulang) lewat kait DevTools.
    const ms = await page.evaluate(async (t) => {
      const el = [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === t);
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      let last = performance.now();
      const obs = new MutationObserver(() => (last = performance.now()));
      obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      window.__commits = 0;
      const start = performance.now();
      el.click();
      while (performance.now() - last < 400 && performance.now() - start < 15000) await new Promise((r) => setTimeout(r, 25));
      obs.disconnect();
      return { ms: Math.round(last - start), commits: window.__commits };
    }, t);
    (results[t] ??= []).push(ms);
  }
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const rows = Object.entries(results).map(([t, a]) => [t, median(a.map((x) => x.ms)), median(a.map((x) => x.commits))]);
console.log(`== ${label} (median ${ROUNDS}×, CPU 6× lebih lambat) ==`);
for (const [t, m, c] of rows) console.log(`${String(m).padStart(6)} ms  ${String(c).padStart(3)} gambar  ${t}`);
console.log(`${String(Math.round(rows.reduce((s, [, m]) => s + m, 0) / rows.length)).padStart(6)} ms  rata-rata`);
await browser.close();
