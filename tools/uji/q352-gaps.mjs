// Ukur jarak tampak (tinta) antar-baris: kartu ringkasan Dashboard dan sekitar kolom pencarian Catat Transaksi (Log Q-352).
// Pakai: node q352-gaps.mjs  → pita tinta (y awal–akhir, dp) + jarak antarpita, Klasik & Modern @393
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const S = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

async function bands(page, clip, inset = 3) {
  const png = await page.screenshot({ clip, encoding: 'base64' });
  return page.evaluate(async (data, inset, S) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    // Warna latar = piksel tengah baris kedua dari atas di tepi kiri dalam
    const at = (x, y) => { const i = (y * c.width + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const bg = at(inset * S + 2, Math.floor(c.height / 2));
    const rows = [];
    for (let y = 0; y < c.height; y++) {
      let ink = false;
      for (let x = inset * S; x < c.width - inset * S; x++) { const p = at(x, y); if (Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 60) { ink = true; break; } }
      rows.push(ink);
    }
    const out = []; let start = -1;
    rows.forEach((v, y) => { if (v && start < 0) start = y; if (!v && start >= 0) { out.push([start / S, (y - 1) / S]); start = -1; } });
    if (start >= 0) out.push([start / S, (rows.length - 1) / S]);
    return { h: c.height / S, out };
  }, png, inset, S);
}
const show = (tag, r) => {
  let prev = 0; const parts = [];
  for (const [a, b] of r.out) { parts.push(`gap ${(a - prev).toFixed(1)} | tinta ${a.toFixed(1)}–${b.toFixed(1)}`); prev = b; }
  parts.push(`gap ${(r.h - prev).toFixed(1)} (tepi)`);
  console.log(`\n${tag}\n  ` + parts.join('\n  '));
};

for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: S, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')).at(-1)?.click());
  await sleep(800);
  for (const withSales of [false, true]) {
  if (withSales) {
    await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
    await sleep(800);
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi transaksi contoh')).at(-1)?.click());
    await sleep(1200);
    // Satu transaksi dijadikan hari ini supaya kartu menampilkan angka (tanpa keterangan "Belum ada penjualan")
    await page.evaluate(() => {
      const txs = JSON.parse(localStorage.getItem('db.transactions') || '[]');
      const tx = txs.find((t) => t.status === 'VALID');
      tx.createdAt = new Date(Date.now() - 10 * 60000).toISOString();
      localStorage.setItem('db.transactions', JSON.stringify(txs));
    });
  }
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  // Kartu = leluhur terdekat judul "Ringkasan hari ini" yang punya radius
  const card = await page.evaluate(() => {
    const h = [...document.querySelectorAll('*')].filter((e) => e.textContent.replace(/2060/g, '') === 'Ringkasan hari ini').at(-1);
    let el = h; while (el && (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' || el.getBoundingClientRect().height < 100)) el = el.parentElement;
    el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -10);
    return true;
  });
  await sleep(400);
  const r = await page.evaluate(() => {
    const h = [...document.querySelectorAll('*')].filter((e) => e.textContent.replace(/2060/g, '') === 'Ringkasan hari ini').at(-1);
    let el = h; while (el && (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' || el.getBoundingClientRect().height < 100)) el = el.parentElement;
    const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  show(`${mode} kartu ringkasan ${withSales ? 'ADA penjualan' : 'kosong'} (tinggi ${r.height})`, await bands(page, { x: r.x + 2, y: r.y + 2, width: r.width - 4, height: r.height - 4 }, 1));

  }
  // Catat Transaksi: dari bawah header sampai baris pertama daftar
  await page.goto(`${BASE}/t01`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  const f = await page.evaluate(() => {
    const input = document.querySelector('input');
    const b = input.getBoundingClientRect();
    return { x: 0, y: Math.max(0, b.y - 50), width: 393, height: b.height + 110 };
  });
  show(`${mode} Catat Transaksi sekitar kolom pencarian (clip y ${f.y})`, await bands(page, f, 1));
  await page.screenshot({ path: `shots/q352-t01-${mode}.png`, clip: f });
  await page.close();
}
await browser.close();
