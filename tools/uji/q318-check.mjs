// Log Q-318: periode Loyalitas Aktif (terakhir) bisa diubah nama & Tanggal Selesai; Tanggal Mulai terkunci. 393 × 2 mode.
// Data sendiri: satu periode Aktif (mulai 10 hari lalu, selesai 30 hari lagi). Aturan tanggal (Selesai paling cepat hari
// ini) diuji di unit test domain; di sini alur layarnya.
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const mode of ['klasik', 'modern']) {
  const tag = `${mode} @393`;
  const page = await (await browser.createBrowserContext()).newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, isMobile: true, hasTouch: true });
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 10);
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await page.evaluate(
    (m, s, e) => {
      localStorage.setItem('setting.tampilan', m);
      localStorage.setItem('db.loyaltyPeriods', JSON.stringify([{ id: 'p-aktif', name: 'Periode Uji Aktif', start: s, end: e }]));
    },
    mode,
    key(start),
    key(end),
  );
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
  const press = (l) =>
    page.evaluate((l) => {
      const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').startsWith(l));
      all.at(-1)?.click();
      return all.length > 0;
    }, l);
  await page.goto(`${BASE}/y01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  // ✏ di lembar Pilih periode (Log Q-320)
  await press('Pilih periode');
  await sleep(700);
  ok(`${tag} periode Aktif terakhir → ✏ di lembar Pilih periode`, (await text()).includes(' · Aktif') && (await press('Ubah Periode Uji Aktif')));
  await sleep(1200);
  const t1 = await text();
  ok(`${tag} Ubah: Tanggal Mulai terkunci + dijelaskan`, t1.includes('Periode ini sudah berjalan, jadi Tanggal Mulai tetap.') && !t1.includes('Pilih Tanggal Mulai'), t1.slice(0, 200));
  ok(`${tag} Ubah: keterangan Tanggal Selesai`, t1.includes('paling cepat hari ini'));
  // Saran Satu tahun → Tanggal Selesai berubah, simpan
  await press('Satu tahun');
  await sleep(400);
  await press('Simpan');
  await sleep(1200);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('db.loyaltyPeriods') || '[]')[0]);
  const wantEnd = key(new Date(start.getFullYear() + 1, start.getMonth(), start.getDate() - 1));
  ok(`${tag} disimpan: Tanggal Mulai tetap, Tanggal Selesai = satu tahun`, saved.start === key(start) && saved.end === wantEnd && (await text()).includes('diubah'), JSON.stringify(saved));
  await page.close();
}
console.log(out.join('\n'));
await browser.close();
