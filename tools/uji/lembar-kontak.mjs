// Lembar kontak: banyak gambar layar dalam satu gambar berlabel, untuk tinjauan visual cepat (tahap responsif, Log Q-370).
// Pakai: node lembar-kontak.mjs <folder> <awalan-nama> <kolom> <lebar-gambar-kecil> [per-lembar]
// Contoh: node lembar-kontak.mjs shots/resp1/tablet klasik-1280x800 4 380 12 → shots/kontak/klasik-1280x800-1.png, -2.png, …
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const [dir, prefix, colsArg, thumbArg, perArg] = process.argv.slice(2);
const cols = Number(colsArg) || 4;
const thumb = Number(thumbArg) || 300;
const per = Number(perArg) || 12;
const files = fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.png')).sort();
fs.mkdirSync('shots/kontak', { recursive: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
for (let i = 0; i < files.length; i += per) {
  const chunk = files.slice(i, i + per);
  const html = `<body style="margin:0;background:#888;font:12px sans-serif"><div style="display:grid;grid-template-columns:repeat(${cols},${thumb}px);gap:6px;padding:6px">${chunk
    .map((f) => `<figure style="margin:0;background:#fff"><figcaption style="padding:2px 4px">${f.slice(prefix.length + 1, -4)}</figcaption><img style="width:${thumb}px;display:block" src="data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}"></figure>`)
    .join('')}</div></body>`;
  await page.setViewport({ width: cols * (thumb + 6) + 6, height: 400 });
  await page.setContent(html, { waitUntil: 'load' });
  const out = `shots/kontak/${prefix}-${i / per + 1}.png`;
  await page.screenshot({ path: out, fullPage: true });
  console.log(out);
}
await browser.close();
