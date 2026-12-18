// Ikon FAB tepat di tengah? Mengukur tinta putih ikon di dalam FAB (screenshot 4×) terhadap titik tengah FAB, di halaman
// ber-FAB, Klasik + Modern, lebar 393 dan 800 (tablet). Pakai: node fab-tengah.mjs [rute ...]
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['/r01?tab=rencana', '/p01', '/t01', '/u06', '/l01'];
const DPR = Number(process.env.DPR || 4);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
// Hanya Modern: FAB bulat ikon saja (Klasik lebar berlabel, ikon + label dipusatkan sebagai satu kelompok)
for (const mode of ['modern']) {
  for (const width of [393, 800]) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width, height: 780, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    for (const route of routes) {
      await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle0' });
      await sleep(1200);
      // FAB = tombol berposisi absolute berlatar warna utama di kanan bawah
      const box = await page.evaluate(() => {
        const el = [...document.querySelectorAll('[role=button]')].filter((e) => getComputedStyle(e).position === 'absolute' && getComputedStyle(e).backgroundColor === 'rgb(0, 104, 116)' && e.getClientRects().length).at(-1);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, label: el.getAttribute('aria-label') };
      });
      if (!box) {
        console.log(`${mode} @${width} ${route}: tanpa FAB`);
        continue;
      }
      const shot = await page.screenshot({ clip: { x: box.x, y: box.y, width: box.width, height: box.height }, encoding: 'base64' });
      // Piksel dibaca lewat canvas di halaman (tanpa pustaka PNG); tinta ikon = piksel hampir putih
      const { minX, maxX, minY, maxY, w, h } = await page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
        for (let y = 0; y < c.height; y++)
          for (let x = 0; x < c.width; x++) {
            const i = (y * c.width + x) * 4;
            // Hanya di dalam lingkaran (sudut gambar = latar halaman yang juga terang)
            const inCircle = (x - c.width / 2) ** 2 + (y - c.height / 2) ** 2 < (c.width * 0.4) ** 2;
            if (inCircle && d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) {
              minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
            }
          }
        return { minX, maxX, minY, maxY, w: c.width, h: c.height };
      }, shot);
      const png = { width: w, height: h };
      const s = DPR;
      const dx = ((minX + maxX + 1) / 2 - png.width / 2) / s;
      const dy = ((minY + maxY + 1) / 2 - png.height / 2) / s;
      console.log(`${mode} @${width} ${route} [${box.label}] ${box.width.toFixed(0)}×${box.height.toFixed(0)}: tinta ${((maxX - minX + 1) / s).toFixed(1)}×${((maxY - minY + 1) / s).toFixed(1)}, geser dari tengah x ${dx.toFixed(2)} y ${dy.toFixed(2)} dp`);
    }
    await ctx.close();
  }
}
await browser.close();
