// Rincian Uang Masuk (Log Q-228 A) + Daftar Pembayaran + Rincian Biaya QRIS (Log Q-231), Klasik + Modern. Data: produk + transaksi
// contoh, lalu satu hutang ber-uang muka QRIS hari ini dan satu cicilan QRIS hari ini. Memeriksa angka cocok dengan
// halaman tujuan tautan, tata letak, dan menyimpan gambar di shots/q228-*. Pakai: node q228-check.mjs [lebar]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const W = Number(process.argv[2] ?? 393);
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const shots = new URL('./shots/', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (label, cond) => {
  if (!cond) fails.push(label);
  console.log(`${cond ? 'OK   ' : 'GAGAL'} ${label}`);
};

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: W, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
// Tombol berlabel `prefix` yang terlihat, urutan ke-`index` (negatif = dari belakang)
const click = (prefix, index = -1) =>
  page.evaluate(
    (p, i) => {
      const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim().startsWith(p));
      const el = all.at(i);
      el?.click();
      return !!el;
    },
    prefix,
    index,
  );
const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
const layout = async (label) => {
  await page.evaluate(checker);
  const res = await page.evaluate((l) => window.__layoutCheck(l), label);
  ok(`tata letak ${res}`, res.endsWith(': OK'));
};
const shot = (name) => page.screenshot({ path: fileURLToPath(new URL(`q228-${name}-${W}.png`, shots)) });

await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi 13 produk contoh');
await sleep(800);
await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1200);

// Satu hutang ber-DP dijadikan hari ini dengan DP lewat QRIS Rp20.000, dan satu cicilan QRIS Rp7.500 hari ini
const data = await page.evaluate(() => {
  const txs = JSON.parse(localStorage.getItem('db.transactions') || '[]');
  const pays = JSON.parse(localStorage.getItem('db.debtPayments') || '[]');
  const dp = pays.find((p) => p.kind === 'DP' && p.status === 'VALID' && txs.find((t) => t.id === p.transactionId)?.status === 'VALID');
  if (!dp) return null;
  const at = new Date(Date.now() - 20 * 60000).toISOString();
  const tx = txs.find((t) => t.id === dp.transactionId);
  tx.createdAt = at;
  Object.assign(dp, { paidAt: at, method: 'QRIS', amount: 20000, mdrFee: 140 });
  pays.push({ id: 'cicil-uji', transactionId: tx.id, paidAt: new Date(Date.now() - 5 * 60000).toISOString(), amount: 7500, method: 'QRIS', mdrFee: 53, kind: 'CICILAN', status: 'VALID' });
  localStorage.setItem('db.transactions', JSON.stringify(txs));
  localStorage.setItem('db.debtPayments', JSON.stringify(pays));
  return { number: tx.number };
});
ok('data uji hutang ber-uang muka disiapkan', !!data);

for (const mode of ['klasik', 'modern']) {
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  const tag = mode;
  // Rincian Uang Masuk (Log Q-228 A): Uang muka hutang baris sendiri; Pembayaran hutang → [Lihat pembayaran]
  await page.goto(`${BASE}/l05?jenis=masuk`, { waitUntil: 'networkidle0' });
  await sleep(900);
  let t = await text();
  const qris = t.slice(t.indexOf('Saldo QRIS'));
  ok(`${tag} Saldo QRIS: baris "Uang muka hutang Rp20.000"`, qris.includes('Uang muka hutang\nRp20.000'));
  ok(`${tag} Pembayaran hutang Rp7.500 + [Lihat pembayaran], tanpa [Lihat hutang]`, qris.includes('Pembayaran hutang\nRp7.500') && qris.includes('Lihat pembayaran') && !t.includes('Lihat hutang'));
  await layout(`l05 ${tag}`);
  await page.evaluate(() => [...document.querySelectorAll('div')].find((d) => d.innerText === 'Saldo QRIS')?.scrollIntoView());
  await sleep(300);
  await shot(`rincian-qris-${mode}`);

  await click('Lihat pembayaran', -2);
  await sleep(900);
  t = await text();
  ok(`${tag} → Uang Muka Hutang: total Rp20.000, keterangan "Uang muka hutang"`, page.url().includes('/l08') && t.includes('Total uang muka\nRp20.000') && t.includes(data.number) && t.includes('Uang muka hutang'));
  await layout(`l08 dp ${tag}`);
  await page.evaluate((n) => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').includes(n))?.click(), data.number);
  await sleep(900);
  ok(`${tag} baris → Detail Transaksi`, page.url().includes('/t13'));
  await page.goBack();
  await sleep(700);
  await page.goBack();
  await sleep(700);
  await click('Lihat pembayaran', -1);
  await sleep(900);
  t = await text();
  ok(`${tag} → Pembayaran Hutang: total Rp7.500, keterangan "Cicilan ke-1"`, page.url().includes('macam=cicilan') && t.includes('Total pembayaran hutang\nRp7.500') && t.includes('Cicilan ke-1'));
  await layout(`l08 cicilan ${tag}`);
  await shot(`cicilan-${mode}`);

  // Rincian Beban → Biaya QRIS (MDR) [Lihat rincian] (Log Q-231): jumlah biaya daftar = baris MDR
  await page.goto(`${BASE}/l04?jenis=beban`, { waitUntil: 'networkidle0' });
  await sleep(900);
  t = await text();
  const mdrLine = t.split('Biaya QRIS (MDR)\n')[1]?.split('\n')[0];
  ok(`${tag} Rincian Beban: baris MDR, tanpa "(mengurangi laba)", ada [Lihat rincian]`, !!mdrLine && !t.includes('mengurangi laba') && t.includes('Lihat rincian'));
  await layout(`l04 beban ${tag}`);
  await click('Lihat rincian', -1);
  await sleep(900);
  t = await text();
  ok(`${tag} → Rincian Biaya QRIS: total = baris MDR (${mdrLine}), keterangan per pembayaran`, page.url().includes('macam=mdr') && t.includes(`Total biaya QRIS (MDR)\n${mdrLine}`) && t.includes('Uang muka hutang · biaya Rp140') && t.includes('Cicilan ke-1 · biaya Rp53'));
  await layout(`l08 mdr ${tag}`);
  await shot(`mdr-${mode}`);
}
await browser.close();
console.log(fails.length ? `\n${fails.length} GAGAL` : '\nSemua OK');
