// Elemen yang ikut digambar tetapi tidak terlihat (pemborosan, aturan kinerja: dialog/lembar/isi tab lain digambar
// hanya saat dibuka): display:none, visibility hidden, opacity 0, atau berukuran 0×0 tanpa isi terlihat.
// Pakai: node elem-tersembunyi.mjs [rute ...]   (bawaan: halaman utama), 393×780, Klasik + Modern, data contoh
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['/u01', '/u02', '/p01', '/p04', '/p05', '/p06', '/t01', '/t05', '/l01', '/r03'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')).at(-1)?.click());
  await sleep(800);
  for (const route of routes) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    const r = await page.evaluate(() => {
      // Hanya halaman paling depan (layar lain di tumpukan navigasi web ikut ada di DOM)
      const all = [...document.querySelectorAll('#root div, #root span, #root img, #root input')];
      const hidden = [];
      for (const el of all) {
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const why =
          cs.display === 'none' ? 'display:none' : cs.visibility === 'hidden' ? 'hidden' : cs.opacity === '0' ? 'opacity 0' : rect.width === 0 && rect.height === 0 && el.children.length > 0 ? '0×0 berisi' : null;
        if (why) {
          // Leluhur yang sudah tersembunyi tidak dihitung ulang
          if (hidden.some((h) => h.el.contains(el))) continue;
          hidden.push({ el, why, size: el.querySelectorAll('*').length + 1, text: (el.textContent || '').trim().slice(0, 40), label: el.getAttribute('aria-label') });
        }
      }
      return { total: all.length, hidden: hidden.filter((h) => h.size >= 3).map(({ why, size, text, label }) => `${why} ${size} el: ${label || text}`) };
    });
    console.log(`${mode} ${route}: ${r.total} elemen; tersembunyi ≥3 el: ${r.hidden.length ? '\n   ' + r.hidden.join('\n   ') : '-'}`);
  }
  await ctx.close();
}
await browser.close();
