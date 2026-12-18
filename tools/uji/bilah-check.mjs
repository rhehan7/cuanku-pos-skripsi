// Tombol / teks yang tertimbun bilah navigasi Android (temuan pemilik di aplikasi build 18/11/2026, Log Q-283).
// Pratinjau web meniru bilah status 24 dp + bilah navigasi 48 dp (komponen NavBarSimulation, kunci `uji.bilah-navigasi`),
// layar 393×852 (Redmi 9T). Setiap halaman digulir sampai paling bawah, lalu dicari tombol/kolom/teks yang masih terlihat
// di daerah bilah navigasi (tidak bisa ditekan / dibaca di HP). Pakai: node bilah-check.mjs [klasik|modern]
// Putaran kedua: layar pendek (393×560) + data banyak, supaya setiap daftar pasti lebih panjang dari layar. Tanpa itu daftar
// yang muat selayar selalu lolos walau baris terakhirnya akan tertimbun (Detail Pelanggan, temuan pemilik 07/12/2026, Log Q-525).
// → daftar GAGAL + gambar shots/bilah-<mode>-<halaman>.png
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const BAR = 48;
const ROUTES = [
  '/u01', '/u02', '/u03', '/u04', '/p01', '/p01?tab=menipis', '/p04', '/p05', '/p06', '/p12', '/p09',
  '/t01', '/t05', '/t08', '/t10', '/t11', '/t12', '/t13', '/t16', '/t17', '/t19', '/t20',
  '/l01', '/l03', '/l04', '/l05', '/l06', '/l06-pembelian', '/l07', '/l08?akun=QRIS&macam=cicilan',
  '/r01?tab=rencana', '/r02', '/r02-pilih', '/r05-mulai', '/r01?tab=sedang', '/r01?tab=riwayat', '/r04-stok', '/y01', '/y02', '/y03', '/y04',
  '/k01', '/k02', '/k03', '/k04', '/k05', '/t02', '/t03', '/t14', '/r03-ubah', '/uji-printer',
];
const modes = ['klasik', 'modern'].filter((mode, _, all) => !all.some((m) => process.argv.includes(m)) || process.argv.includes(mode));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
const click = (prefix) =>
  page.evaluate((p) => {
    const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim().startsWith(p));
    all.at(-1)?.click();
    return all.length > 0;
  }, prefix);

await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi 13 produk contoh');
await sleep(800);
await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1500);
// Satu belanja berjalan (tab Sedang Belanja berisi)
await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
await sleep(900);
for (const b of (await page.$$('[role=checkbox]')).slice(0, 4)) {
  if (await b.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0 && !(e.getAttribute('aria-label') || '').startsWith('Pilih semua'))) await b.click();
}
await click('Masukkan ke Rencana Belanja');
await sleep(600);
await page.goto(`${BASE}/r05-mulai`, { waitUntil: 'networkidle0' });
await sleep(900);
await click('Mulai Belanja');
await sleep(900);
await page.evaluate((bar) => localStorage.setItem('uji.bilah-navigasi', String(bar)), BAR);
// Halaman yang butuh data (temuan pemilik 27/11/2026 di build: [Tambah ke Keranjang] Isi Jumlah tertimbun bilah navigasi;
// dulu /t03 diuji tanpa produk sehingga yang tampil hanya pesan "tidak ditemukan"): produk contoh pertama yang berstok
const productId = await page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.stock > 0 && !p.archivedAt)?.id);
if (productId) ROUTES.push(`/t03?id=${productId}`, `/p06?id=${productId}`, `/p09?id=${productId}`);
ROUTES.push('/b01', '/pesanan', '/y05');
// Data banyak untuk putaran kedua: satu pelanggan dengan 25 hutang, 15 pelanggan lain berhutang, periode Loyalitas aktif, 20 pesanan
const LONG_ROUTES = await page.evaluate(() => {
  const get = (k) => JSON.parse(localStorage.getItem(k) || '[]');
  const day = (n) => new Date(Date.now() + n * 86400000);
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const at = new Date().toISOString();
  const people = Array.from({ length: 16 }, (_, i) => ({ id: `bilah-${i}`, name: `Pelanggan Bilah ${i + 1}`, phone: '081234567890', createdAt: at, updatedAt: at }));
  localStorage.setItem('db.customers', JSON.stringify([...get('db.customers'), ...people]));
  const txs = get('db.transactions');
  const sample = txs.find((t) => t.status === 'VALID' && t.paymentMethod === 'TUNAI');
  const debt = (id, customerId, n) => ({ ...sample, id, number: `TRX-BILAH-${id}`, customerId, createdAt: day(-(n % 9)).toISOString(), paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS', paidOffAt: null, cashReceived: null, changeAmount: null });
  const debts = [...Array.from({ length: 25 }, (_, n) => debt(`b${n}`, 'bilah-0', n)), ...people.slice(1).map((x, n) => debt(`c${n}`, x.id, n))];
  const anonymous = Array.from({ length: 20 }, (_, n) => ({ ...sample, id: `a${n}`, number: `TRX-BILAH-a${n}`, customerId: null, createdAt: day(-(n % 9)).toISOString() }));
  localStorage.setItem('db.transactions', JSON.stringify([...txs, ...debts, ...anonymous]));
  localStorage.setItem('db.loyaltyPeriods', JSON.stringify([{ id: 'bilah-p', name: 'Periode Bilah', start: dayKey(day(-40)), end: dayKey(day(40)) }]));
  const items = [{ productId: get('db.products')[0].id, qty: 1, mode: 'sisa' }];
  localStorage.setItem('db.orders', JSON.stringify(people.map((x, n) => ({ id: `o${n}`, number: `PSN-BILAH-${n}`, customerId: x.id, customerName: x.name, items, lines: [{ name: 'x', qtyText: '1 pcs', amount: 1000 }], total: 1000, createdAt: at, status: 'MENUNGGU' }))));
  return ['/u01', '/t01', '/t12?periode=bulan-ini', '/t13?id=b0', '/t13?id=a0', '/t16', '/t17?pelanggan=bilah-0', '/t20', '/pesanan', '/pesanan-nota?id=o0',
    '/y01', '/y04?periode=bilah-p&pelanggan=bilah-0', '/y04?periode=bilah-p&pelanggan=tanpa-nama', '/p01', '/p01?tab=menipis', '/p12', '/r01?tab=rencana', '/r01?tab=sedang', '/r02-pilih', '/l01', '/l03', '/l04', '/l05', '/l06', '/l07', '/u02', '/b01'];
});
// Jarak minimal isi terakhir ke bilah navigasi setelah digulir ke bawah (pemilik 27/11/2026: Pengaturan Toko "jarak bawahnya
// pendek banget"): kurang dari ini = terlalu mepet walau tidak tertimbun
const MIN_GAP = 12;

const fails = [];
// `panjang` sebagai argumen = putaran kedua saja (cepat)
const PASSES = process.argv.includes('panjang') ? [[560, LONG_ROUTES]] : [[852, ROUTES], [560, LONG_ROUTES]];
for (const mode of modes) for (const [height, routes] of PASSES) {
  await page.setViewport({ width: 393, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  for (const route of routes) {
    await page.goto(BASE + route, { waitUntil: 'networkidle0' });
    await sleep(1100);
    const hits = await page.evaluate(async (bar, minGap) => {
      const vh = innerHeight;
      // Gulir setiap wadah gulir sampai ujung bawah (yang tertimbun di posisi akhir = tidak pernah bisa ditekan)
      // Berulang: daftar panjang digambar bertahap sambil digulir, jadi ujungnya baru ketemu setelah beberapa kali
      for (let previous = -1, round = 0; round < 25; round++) {
        let total = 0;
        for (const el of document.querySelectorAll('*')) {
          const cs = getComputedStyle(el);
          if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
            el.scrollTop = el.scrollHeight;
            total += el.scrollHeight;
          }
        }
        await new Promise((r) => setTimeout(r, 400));
        if (total === previous) break;
        previous = total;
      }
      const out = [];
      const seen = new Set();
      const covered = (el) => {
        const rc = el.getBoundingClientRect();
        if (!rc.width || !rc.height || rc.bottom <= vh - bar + 0.5 || rc.top >= vh) return false;
        // Titik di bagian yang masuk daerah bilah: masih elemen ini yang tampil di sana (bukan tertutup wadah lain)?
        const y = Math.max(vh - bar + 1, Math.min(vh - 1, rc.top + 2));
        const x = Math.min(rc.right - 2, Math.max(rc.left + 2, (rc.left + rc.right) / 2));
        const top = document.elementFromPoint(x, y);
        return !!top && (el === top || el.contains(top));
      };
      for (const el of document.querySelectorAll('[role=button],[role=radio],[role=checkbox],[role=switch],[role=link],[role=tab],input,textarea')) {
        if (covered(el)) {
          const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || '?').trim().replace(/\s+/g, ' ').slice(0, 40);
          if (!seen.has(name)) out.push('tombol: ' + name), seen.add(name);
        }
      }
      for (const el of document.querySelectorAll('div,span')) {
        if (el.children.length || (el.innerText || '').trim().length < 2) continue;
        if (el.closest('[role=button],[role=radio],[role=checkbox],[role=link],[role=tab]')) continue;
        if (covered(el)) {
          const name = el.innerText.trim().replace(/\s+/g, ' ').slice(0, 40);
          if (!seen.has(name)) out.push('teks: ' + name), seen.add(name);
        }
      }
      // Terlalu mepet: isi yang bisa digulir berakhir < MIN_GAP di atas bilah navigasi (bukan bilah bawah yang memang menempel)
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (!((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1)) continue;
        const box = el.getBoundingClientRect();
        // Wadah gulir yang menyentuh dasar layar: isi terakhirnya harus berhenti MIN_GAP di atas bilah
        if (box.bottom < vh - 1) continue;
        let last = 0;
        for (const child of el.querySelectorAll('[role=button],input,div,span')) {
          if (child.children.length && !child.matches('[role=button],input')) continue;
          const rc = child.getBoundingClientRect();
          if (rc.width && rc.height && (child.innerText || child.matches('[role=button],input')) && rc.bottom > last) last = rc.bottom;
        }
        if (last && last > vh - bar - minGap) out.push(`mepet: isi berakhir ${Math.round(vh - bar - last)} dp di atas bilah`);
      }
      return out;
    }, BAR, MIN_GAP);
    const tag = `${mode} ${height} ${route}`;
    if (hits.length) {
      fails.push(`${tag}: ${hits.join(' | ')}`);
      console.log(`GAGAL ${tag}: ${hits.join(' | ')}`);
      await page.screenshot({ path: `shots/bilah-${mode}-${route.replace(/[^a-z0-9]+/gi, '_')}.png` });
    } else console.log(`OK    ${tag}`);
  }
}
await page.evaluate(() => localStorage.removeItem('uji.bilah-navigasi'));
await browser.close();
console.log(fails.length ? `\n${fails.length} GAGAL` : '\nSemua OK');
