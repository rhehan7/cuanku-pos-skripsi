// Log Q-385: layar potong foto produk sendiri. Tambah Produk → [Tambah Foto] → [Pilih dari galeri] (berkas contoh) → layar
// "Atur foto produk": kotak persegi, [Perbesar] memperbesar, geser dengan jari (mouse) memindah foto, [Putar] menukar sisi,
// [Perkecil] di batas → pesan (jangan pernah diam), [Selesai] → isian Foto produk berisi foto. [Batal] → tanpa foto.
// 2 ukuran × 2 mode + cek tata letak; gambar: shots/q385-<mode>-<lebar>.png. Pakai: node q385-check.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const SAMPLE = new URL('../../app/assets/icon.png', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond || !info ? '' : ` (${info})`));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: false });
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    const press = (label) =>
      page.evaluate((l) => {
        const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && ((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')).includes(l));
        all.at(-1)?.click();
        return all.length > 0;
      }, label);
    // Foto di dalam kotak: ukuran tampil + letak terhadap kotak
    const photo = () =>
      page.evaluate(() => {
        const box = document.querySelector('[aria-label^="Kotak foto produk"]');
        const img = box?.querySelector('img') ?? box?.querySelector('[style*="background-image"]');
        if (!box || !img) return null;
        const b = box.getBoundingClientRect();
        const r = img.getBoundingClientRect();
        return { box: Math.round(b.width), w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left - b.left), y: Math.round(r.top - b.top), cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
      });
    await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p04`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await press('Tambah Foto');
    await sleep(700);
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), press('Pilih dari galeri')]);
    await chooser.accept([SAMPLE]);
    await sleep(2500);
    ok(`${tag} layar "Atur foto produk" terbuka`, (await text()).includes('Atur foto produk') && !!(await photo()));
    await page.evaluate((c) => eval(c), checker);
    const line = await page.evaluate((n) => window.__layoutCheck(n), `${tag} layar potong`);
    ok(`${tag} tata letak`, /: OK$/.test(line), line);
    await page.screenshot({ path: `shots/q385-${mode}-${w}.png` });
    const start = await photo();
    ok(`${tag} awal: foto menutupi kotak`, start.w >= start.box && start.h >= start.box && start.x <= 0 && start.y <= 0, JSON.stringify(start));
    await press('Perkecil');
    await sleep(500);
    ok(`${tag} [Perkecil] di batas → pesan`, (await text()).includes('terlihat utuh'));
    await press('Perbesar');
    await sleep(500);
    const zoomed = await photo();
    ok(`${tag} [Perbesar] memperbesar foto`, zoomed.w > start.w, `${start.w} → ${zoomed.w}`);
    // Geser 40 titik ke kanan bawah dengan mouse (satu jari)
    await page.mouse.move(zoomed.cx, zoomed.cy);
    await page.mouse.down();
    await page.mouse.move(zoomed.cx + 20, zoomed.cy + 20, { steps: 4 });
    await page.mouse.move(zoomed.cx + 40, zoomed.cy + 40, { steps: 4 });
    await page.mouse.up();
    await sleep(400);
    const moved = await photo();
    ok(`${tag} geser memindah foto (tetap menutupi kotak)`, moved.x !== zoomed.x && moved.x <= 0 && moved.y <= 0, `${zoomed.x},${zoomed.y} → ${moved.x},${moved.y}`);
    await press('Putar');
    await sleep(2000);
    ok(`${tag} [Putar] berjalan (foto kembali di tengah)`, !!(await photo()) && !(await text()).includes('gagal'));
    await press('Selesai');
    await sleep(2500);
    const after = await text();
    ok(`${tag} [Selesai] → isian berisi foto`, !after.includes('Atur foto produk') && after.includes('Ganti foto') && after.includes('Hapus foto'));
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
