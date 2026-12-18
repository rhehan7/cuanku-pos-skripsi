// Gabungkan beberapa gambar layar berdampingan (pakai Chrome, tanpa pustaka gambar)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const [out, ...pairs] = process.argv.slice(2);
const items = [];
for (let i = 0; i < pairs.length; i += 2) items.push({ file: pairs[i], label: pairs[i + 1] });
const html = `<body style="margin:0;background:#fff;font:600 18px sans-serif;display:flex;gap:16px;padding:12px">${items
  .map((it) => `<div><div style="padding:4px 0 8px">${it.label}</div><img src="data:image/png;base64,${fs.readFileSync(it.file).toString('base64')}" style="width:393px;border:1px solid #999"></div>`)
  .join('')}</body>`;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: items.length * 409 + 24, height: 840 });
await page.setContent(html);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
