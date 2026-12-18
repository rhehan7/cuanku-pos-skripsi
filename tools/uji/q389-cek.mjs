// Log Q-389–Q-394: [+ Tambah] Kelola Produk/Kategori/Pelanggan di header (Q-393), Laporan dibuka lagi selalu Hari ini (Q-394 dibatalkan), "Rp" kecil berjarak di nominal, [Catat] Laporan di header, bilah pembanding UAT di halaman.
// 393 × 780, Klasik + Modern. Gambar: shots/q389-<halaman>-<mode>.png. Pakai: node q389-cek.mjs
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond || !info ? '' : ` (${info})`));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true });
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
  const press = (label) =>
    page.evaluate((l) => {
      const all = [...document.querySelectorAll('[role=button],[role=radio],[role=tab]')].filter((e) => e.getClientRects().length && ((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')).includes(l));
      all.at(-1)?.click();
      return all.length > 0;
    }, label);
  await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);

  // Kartu produk: "Rp" lebih kecil dari angka, teks tetap "Rp…"
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  // Data uji sendiri: produk contoh lewat alat pratinjau (HP web baru = kosong)
  await press('produk contoh ke HP ini');
  await sleep(2000);
  await page.evaluate(() => window.scrollTo(0, 0));
  const sizes = await page.evaluate(() => {
    const span = [...document.querySelectorAll('div,span')].find((e) => e.children.length === 0 && e.textContent === 'Rp' && e.parentElement?.textContent?.match(/^Rp[\d.]+\//));
    if (!span) return null;
    return { rp: parseFloat(getComputedStyle(span).fontSize), angka: parseFloat(getComputedStyle(span.parentElement).fontSize), gap: getComputedStyle(span).marginRight, teks: span.parentElement.textContent };
  });
  ok(`${mode} kartu produk: Rp kecil + berjarak, teks tetap utuh`, !!sizes && sizes.rp < sizes.angka && sizes.gap !== '0px' && /^Rp\d/.test(sizes.teks), JSON.stringify(sizes));
  await page.screenshot({ path: `shots/q389-p01-${mode}.png` });
  const headerAdd = (label) => page.evaluate((l) => [...document.querySelectorAll(`[aria-label="${l}"]`)].some((e) => e.getClientRects().length && e.getBoundingClientRect().top < 120), label);
  ok(`${mode} Kelola Produk: [Tambah] di header`, await headerAdd('Tambah Produk'));
  for (const [route, label] of [['/p12', 'Tambah Kategori'], ['/t20', 'Tambah Pelanggan']]) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    // Daftar kosong: tombol besar di tengah; ada isinya: [Tambah] di header
    ok(`${mode} ${route}: [Tambah] ada (header atau tombol daftar kosong)`, await page.evaluate((l) => [...document.querySelectorAll('[role=button]')].some((e) => e.getClientRects().length && ((e.getAttribute('aria-label') || '') + (e.innerText || '')).includes(l.split(' ')[0])), label));
  }

  // Laporan: tanpa tombol melayang, [Catat] di header membuka lembar pilihan
  await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  await page.screenshot({ path: `shots/q389-l01-${mode}.png` });
  ok(`${mode} Laporan: [Catat] di header`, await page.evaluate(() => [...document.querySelectorAll('[aria-label="Catat uang"]')].some((e) => e.getBoundingClientRect().top < 120)));
  await press('Catat uang');
  await sleep(700);
  ok(`${mode} Laporan: [Catat] → lembar Catat uang`, (await text()).includes('Catat Pengeluaran'));

  // Laporan tidak mengingat periode (Q-394 dibatalkan): pilih Bulan → ke Dashboard → buka Laporan lagi → kembali Hari ini
  await press('Tutup');
  await page.evaluate(() => document.querySelector('[role=dialog] [aria-label="Tutup"]')?.click());
  await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  // Modern: segmen [Bulan]; Klasik: [Hari ini ▼] → lembar pilihan → Bulan ini
  const clickText = (want) => page.evaluate((w) => {
    const e = [...document.querySelectorAll('[role=radio],[role=button]')].filter((x) => x.getClientRects().length).find((x) => (x.innerText || '').replace(/^\W+/u, '').trim().startsWith(w));
    e?.click();
    return !!e;
  }, want);
  if (!(await page.evaluate(() => [...document.querySelectorAll('[role=radio],[role=button]')].some((x) => (x.innerText || '').trim() === 'Bulan')))) {
    await clickText('Hari ini');
    await sleep(800);
    await clickText('Bulan ini');
  } else await clickText('Bulan');
  await sleep(1000);
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await page.goto(`${BASE}/l01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  const remembered = await page.evaluate(() => [...document.querySelectorAll('[aria-checked="true"],[aria-selected="true"]')].map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim()));
  const isToday = remembered.some((x) => x.includes('Hari')) && !remembered.some((x) => x.includes('Bulan'));
  ok(`${mode} Laporan dibuka lagi: kembali Hari ini`, isToday, JSON.stringify(remembered));

  // Pembanding UAT: buka satu versi → bilah segmen di halaman → ganti versi di tempat
  await page.goto(`${BASE}/uat`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await press('Pembanding A: nama di garis tepi kolom');
  await sleep(1500);
  ok(`${mode} P-04: bilah pembanding tampil, Pembanding A terpilih`, (await text()).includes('Pembanding UAT · P-04') && page.url().includes('label=tepi'));
  await page.screenshot({ path: `shots/q389-uat-a-${mode}.png` });
  await press('Versi sekarang: nama di atas kolom');
  await sleep(1500);
  ok(`${mode} P-04: [Sekarang] → versi sekarang di halaman yang sama`, !page.url().includes('label=tepi') && page.url().includes('/p04') && (await text()).includes('Pembanding UAT · P-04'));
  await page.screenshot({ path: `shots/q389-uat-sekarang-${mode}.png` });
  await press('Tutup bilah pembanding');
  await sleep(500);
  ok(`${mode} [✕] menutup bilah`, !(await text()).includes('Pembanding UAT · P-04'));
  await ctx.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
