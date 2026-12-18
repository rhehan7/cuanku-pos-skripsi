// Log Q-329: kartu "Stok Barang" di akhir Laporan, 393 & 360 × 2 mode, data sendiri. Angkanya = Σ Nilai Persediaan produk
// aktif (mili-rupiah, dibulatkan sekali), sama untuk periode apa pun. Gambar kartu: q329-<mode>-<lebar>.png.
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const checker = readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const rupiah = (n) => `Rp${n.toLocaleString('id-ID')}`;

for (const [w, h] of [
  [393, 780],
  [360, 800],
]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const page = await (await browser.createBrowserContext()).newPage();
    await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh'))?.click());
    await sleep(800);
    // Kopi ABC Susu dibuat Harga Modalnya tidak bulat (75 pcs senilai Rp137.500 → Rp1.833,33), untuk keterangan pembulatan
    // di rincian (Log Q-334): 75 × Rp1.833 = Rp137.475 → "+ Rp25 pembulatan"
    await page.evaluate(() => {
      const rows = JSON.parse(localStorage.getItem('db.products') || '[]');
      localStorage.setItem('db.products', JSON.stringify(rows.map((p) => (p.name === 'Kopi ABC Susu' ? { ...p, stock: 75, inventoryValue: 137_500_000 } : p))));
    });
    // Total = jumlah nilai per produk yang sudah dibulatkan ke rupiah (Log Q-333: sama dengan baris di halaman rincian)
    const expected = await page.evaluate(() => {
      const rows = JSON.parse(localStorage.getItem('db.products') || '[]').filter((p) => !p.archivedAt && p.stock > 0);
      return rows.reduce((s, p) => s + Math.floor((p.inventoryValue + 500) / 1000), 0);
    });
    for (const p of ['hari-ini', 'tahun-ini']) {
      await open(`/l01?p=${p}`);
      const body = await text();
      ok(`${tag} ${p}: kartu Stok Barang = ${rupiah(expected)}`, body.includes('Stok Barang') && body.includes(`Nilai stok barang saat ini\n${rupiah(expected)}`) && body.includes('Tidak mengikuti periode.'), body.slice(body.indexOf('Stok Barang'), body.indexOf('Stok Barang') + 90).replace(/\n/g, ' / '));
    }
    // Urutan judul kartu: versi sekarang = Stok Barang paling akhir; pembanding UAT ?stok=atas = tepat di bawah Ringkasan
    const headings = () => page.evaluate(() => [...document.querySelectorAll('[role=heading]')].map((e) => e.innerText.trim()).filter((s) => /^(Ringkasan|Penjualan|Stok Barang)$/.test(s) || /arus kas|Arus Kas/.test(s)));
    const normal = await headings();
    ok(`${tag} versi sekarang: Stok Barang kartu terakhir`, normal.at(-1) === 'Stok Barang', normal.join(' | '));
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} L-01`));
    await open('/l01?p=hari-ini&stok=atas');
    const top = await headings();
    ok(`${tag} pembanding UAT ?stok=atas: Stok Barang tepat di bawah Ringkasan`, top[0] === 'Ringkasan' && top[1] === 'Stok Barang', top.join(' | '));
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} L-01 stok=atas`));
    await open('/l01?p=hari-ini');
    const rect = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[role=heading]')].find((e) => e.innerText.trim() === 'Stok Barang');
      el?.scrollIntoView({ block: 'center' });
      const r = el?.parentElement?.parentElement?.getBoundingClientRect();
      return r && { x: 0, y: Math.max(0, r.y - 8), width: innerWidth, height: Math.min(r.height + 16, innerHeight - r.y) };
    });
    if (rect) await page.screenshot({ path: `q329-${mode}-${w}.png`, clip: rect });
    // L-09 Rincian per produk (Log Q-333): total sama dengan kartu, baris urut nilai terbesar, jumlah baris = total
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Lihat rincian per produk'))?.click());
    await sleep(1500);
    const detail = await page.evaluate(() =>
      [...document.querySelectorAll('[aria-label]')]
        .map((e) => e.getAttribute('aria-label') || '')
        .filter((a) => /, Rp[\d.]+, Stok /.test(a))
        .map((a) => Number(a.match(/, Rp([\d.]+), Stok /)[1].replace(/\./g, ''))),
    );
    const l09 = await text();
    ok(`${tag} [Lihat rincian per produk] → L-09, total sama dengan kartu`, page.url().includes('/l09') && l09.includes(`Nilai stok barang saat ini\n${rupiah(expected)}`), page.url());
    ok(`${tag} L-09: baris urut nilai terbesar, jumlah baris = total`, detail.length > 0 && detail.every((v, i) => i === 0 || detail[i - 1] >= v) && detail.reduce((s, v) => s + v, 0) === expected, detail.join(','));
    ok(`${tag} L-09: "Stok … × Rp…/satuan" di bawah nama`, / × Rp[\d.]+\/(pcs|kg)/.test(l09));
    ok(`${tag} L-09: selisih pembulatan ditulis (75 × Rp1.833 + Rp25 = Rp137.500)`, l09.includes('Stok 75 pcs × Rp1.833/pcs + Rp25 pembulatan'));
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} L-09`));
    await page.screenshot({ path: `q333-${mode}-${w}.png` });
    await page.close();
  }
}
console.log(out.join('\n'));
await browser.close();
