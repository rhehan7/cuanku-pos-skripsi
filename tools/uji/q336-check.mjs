// Log Q-336: tombol pratinjau "Contoh Harga Modal dibulatkan" di Kelola Produk → keterangan pembulatan (Q-334/Q-335) tampil
// di Edit Produk, Sesuaikan Stok (Ringkasan), dan Rincian Nilai Stok. 393 × 2 mode, data sendiri.
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const mode of ['klasik', 'modern']) {
  const tag = `${mode} @393`;
  const page = await (await browser.createBrowserContext()).newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, isMobile: true, hasTouch: true });
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
  const press = (l) =>
    page.evaluate((l) => {
      const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith(l));
      all.at(-1)?.click();
      return all.length > 0;
    }, l);
  const open = async (path) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1000);
  };
  await open('/p01');
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await open('/p01');
  await press('Contoh Harga Modal dibulatkan');
  await sleep(600);
  ok(`${tag} tanpa produk contoh → diminta isi produk contoh dulu`, !(await press('Contoh Harga Modal dibulatkan')) || (await text()).includes('Isi 13 produk contoh dulu'));
  await press('Isi 13 produk contoh');
  await sleep(800);
  // Temuan pemilik 20/11/2026: nama di data HP bisa berbeda huruf besar/kecil ("Kopi ABC susu") → tetap ditemukan
  await page.evaluate(() => {
    const rows = JSON.parse(localStorage.getItem('db.products') || '[]');
    localStorage.setItem('db.products', JSON.stringify(rows.map((p) => (p.name === 'Kopi ABC Susu' ? { ...p, name: 'Kopi ABC susu' } : p))));
  });
  await open('/p01');
  await press('Contoh Harga Modal dibulatkan');
  await sleep(800);
  const kopi = await page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === 'Kopi ABC susu'));
  ok(`${tag} tombol → Kopi ABC Susu 75 pcs senilai Rp137.500`, kopi?.stock === 75 && kopi.inventoryValue === 137_500_000, JSON.stringify({ stock: kopi?.stock, value: kopi?.inventoryValue }));
  const note = 'Harga Modal dibulatkan dari ±Rp1.833,33/pcs.';
  await open(`/p06?id=${kopi.id}`);
  ok(`${tag} Edit Produk: keterangan pembulatan`, (await text()).includes(note));
  await open(`/p09?id=${kopi.id}`);
  ok(`${tag} Sesuaikan Stok: keterangan di Ringkasan`, (await text()).includes(note));
  await open('/l09');
  ok(`${tag} Rincian Nilai Stok: + Rp25 pembulatan`, (await text()).includes('Stok 75 pcs × Rp1.833/pcs + Rp25 pembulatan'));
  await page.close();
}
console.log(out.join('\n'));
await browser.close();
