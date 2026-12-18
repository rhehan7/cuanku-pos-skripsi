/**
 * Uji acak rumus harga (audit menyeluruh 10/12/2026): ribuan produk & jumlah beli sembarang, setiap hasil dicek terhadap aturan
 * yang harus selalu benar (spesifikasi E.2–E.3):
 * - total bilangan bulat ≥ 0; jumlah pas satu paket tidak lebih mahal dari harga paketnya (sebelum pembulatan);
 * - batas paket: harga jumlah beli tidak lebih mahal dari paket terkecil yang lebih besar darinya;
 * - pembulatan Per item: kelipatan 500, tidak pernah turun lebih dari 250 / naik lebih dari 500;
 * - rincian Coba Hitung (explainCalc) berjumlah persis sama dengan total;
 * - "harganya sama dengan …" (moreForSamePrice) selalu jumlah lebih banyak dengan harga tidak lebih mahal;
 * - harga satu baris keranjang (itemPrice): harga sendiri dipakai apa adanya, diskon item = hitungan − akhir bila lebih murah.
 * Jalankan: node --no-warnings tools/uji/harga-acak-check.mjs [benih] [banyak] (Node 22)
 */
import { path, require, src } from './db-hp.mjs';

const load = (rel) => require(path.join(src, rel));
const { calcPrice, explainCalc, moreForSamePrice, roundPrice, withBasePackage } = load('domain/harga-paket.ts');
const { itemPrice } = load('domain/harga-item.ts');

let seed = Number(process.argv[2] ?? 7);
const COUNT = Number(process.argv[3] ?? 20000);
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (list) => list[int(0, list.length - 1)];
const fails = new Map();
const fail = (name, detail) => {
  if (!fails.has(name)) console.log('GAGAL', name, JSON.stringify(detail));
  fails.set(name, (fails.get(name) ?? 0) + 1);
};

for (let n = 0; n < COUNT; n++) {
  const unit = pick(['pcs', 'pcs', 'kg']);
  const price = int(1, 400) * (rnd() < 0.5 ? 100 : 50) + (rnd() < 0.1 ? int(1, 99) : 0);
  const pkgs = [];
  const used = new Set();
  for (let k = int(0, 4); k > 0; k--) {
    const size = unit === 'pcs' ? int(2, 60) : pick([100, 250, 500, 750, 2000, 2500, 5000, int(50, 9000)]);
    if (used.has(size) || (unit !== 'pcs' && size === 1000)) continue;
    used.add(size);
    const fair = unit === 'pcs' ? price * size : (price * size) / 1000;
    pkgs.push({ size, price: Math.max(1, Math.round(fair * (0.7 + rnd() * 0.5))) });
  }
  const settings = { rounding: pick(['mati', 'item', 'total']), direction: pick(['atas', 'terdekat']), defaultMode: pick(['sisa', 'semua']) };
  const qty = unit === 'pcs' ? int(1, 150) : pick([int(1, 12000), 250, 500, 1000, ...pkgs.map((p) => p.size)]);
  const mode = pick(['sisa', 'semua']);
  const r = calcPrice(mode, unit, price, pkgs, qty, settings);
  const detail = { unit, price, pkgs, qty, mode, settings, total: r.total, before: r.beforeRounding };

  if (!Number.isInteger(r.total) || r.total < 0) fail('total bukan bilangan bulat ≥ 0', detail);
  const sorted = withBasePackage(unit, price, pkgs);
  const exact = sorted.find((p) => p.size === qty);
  // Pas satu paket = harga paket itu, kecuali paket yang lebih besar justru lebih murah (batas paket, aplikasi memperingatkannya)
  if (exact && r.beforeRounding > exact.price) fail('jumlah pas satu paket lebih mahal dari harga paketnya', detail);
  const next = sorted.find((p) => p.size > qty);
  if (next && r.beforeRounding > next.price) fail('lebih mahal dari paket berikutnya', { ...detail, next });
  if (settings.rounding === 'item') {
    if (r.total % 500 !== 0) fail('pembulatan per item bukan kelipatan 500', detail);
    const diff = r.total - r.beforeRounding;
    if (diff > 500 || diff < (settings.direction === 'atas' ? 0 : -250)) fail('pembulatan di luar batas', detail);
    if (r.total !== roundPrice(r.beforeRounding, settings.direction)) fail('pembulatan tidak sama dengan roundPrice', detail);
  } else if (r.total !== r.beforeRounding) fail('tanpa pembulatan per item tetapi total berubah', detail);

  const explained = explainCalc(r, unit, price, pkgs);
  const sum = explained.lines.reduce((s, line) => s + line.amount, 0);
  if (Math.abs(sum - r.total) > 1e-6) fail('rincian Coba Hitung ≠ total', { ...detail, sum });

  const more = moreForSamePrice(r, unit, price, pkgs, settings);
  if (more && (more.qty <= qty || more.total > r.total)) fail('saran jumlah lebih banyak salah', { ...detail, more });

  // Satu baris keranjang: harga sendiri dan diskon item
  const custom = rnd() < 0.3 ? int(1, Math.max(2, r.total * 2)) : undefined;
  const line = itemPrice({ qty, mode, customPrice: custom }, unit, price, pkgs, settings);
  if (custom === undefined && line.final !== r.total) fail('harga baris keranjang ≠ calcPrice', { ...detail, line });
  if (custom !== undefined && line.final !== custom) fail('harga sendiri tidak dipakai apa adanya', { ...detail, line, custom });
  if (line.discount !== Math.max(0, line.calc - line.final)) fail('diskon item ≠ hitungan − akhir', { ...detail, line });
}

console.log(`harga acak: ${COUNT} kasus, benih ${process.argv[2] ?? 7}`);
console.log(fails.size ? [...fails].map(([k, v]) => `  ${v}× ${k}`).join('\n') : '  semua cocok');
process.exit(fails.size ? 1 : 0);
