// Log Q-374 (pemilik 27/11/2026): Keuntungan Loyalitas dari uang yang diterima; hutang belum lunas = keadaan hari ini.
// Alur kasus Dewi: hutang Y dari sebelum periode A + hutang X di periode A, keduanya belum lunas → di periode A dan B
// "Keuntungannya Rp… masuk setelah lunas" = jumlah keuntungan semua hutang yang belum lunas. X dilunasi hari ini (periode B)
// → B: Keuntungan diterima naik + "(termasuk … dari hutang sebelum periode ini)"; A: Keuntungan diterima tidak berubah.
// Juga: riwayat Detail Pelanggan menampilkan hutang lama yang belum lunas, dialog "Cara hitung keuntungan", keterangan di
// Detail Transaksi (hanya hutang belum lunas), dan dialog "Cara hitung untung/laba" di Laporan. 2 ukuran × 2 mode.
// Data sendiri: produk + transaksi contoh, lalu dua transaksi hutang dibuat dari salinan transaksi contoh (tanggal diatur).
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond || !info ? '' : ` (${info})`));
};
const rp = (n) => `Rp${n.toLocaleString('id-ID')}`;
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysFromToday = (n) => {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
};

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const norm = (s) => s.replace(/\u2060/g, '').replace(/\u00A0/g, ' ');
    const text = () => page.evaluate(() => document.body.innerText).then(norm);
    const has = async (s) => (await text()).includes(s);
    const press = (label) =>
      page.evaluate((l) => {
        const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l));
        all.at(-1)?.click();
        return all.length > 0;
      }, label);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1200);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      const line = await page.evaluate((n) => window.__layoutCheck(n), name);
      ok(`${name} tata letak`, /: OK$/.test(line), line);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    await open('/t12');
    await press('Isi transaksi contoh');
    await sleep(1500);

    // Periode A (lampau, Selesai) dan B (Aktif); hutang Y sebelum A, hutang X di A, keduanya dari salinan transaksi contoh
    const setup = await page.evaluate(
      (aStart, aEnd, bStart, bEnd, yAt, xAt) => {
        const customers = JSON.parse(localStorage.getItem('db.customers') || '[]').filter((c) => !c.archivedAt);
        const txs = JSON.parse(localStorage.getItem('db.transactions') || '[]');
        const template = txs.find((t) => t.status === 'VALID' && t.paymentMethod === 'TUNAI' && t.profit > 0);
        if (!customers.length || !template) return null;
        const customer = customers[0];
        const debt = (suffix, at) => ({ ...template, id: `q374-${suffix}`, number: `${template.number}${suffix}`, customerId: customer.id, createdAt: at, paymentMethod: 'HUTANG', paymentStatus: 'BELUM_LUNAS', paidOffAt: null, cashReceived: null, changeAmount: null });
        const y = debt('Y', yAt);
        const x = debt('X', xAt);
        localStorage.setItem('db.transactions', JSON.stringify([...txs, y, x]));
        const a = { id: 'q374-A', name: 'Periode A uji', start: aStart, end: aEnd };
        const b = { id: 'q374-B', name: 'Periode B uji', start: bStart, end: bEnd };
        localStorage.setItem('db.loyaltyPeriods', JSON.stringify([a, b]));
        return { customer: { id: customer.id, name: customer.name }, profit: template.profit, total: template.total };
      },
      key(daysFromToday(-20)),
      key(daysFromToday(-6)),
      key(daysFromToday(-5)),
      key(daysFromToday(30)),
      daysFromToday(-25).toISOString(),
      daysFromToday(-10).toISOString(),
    );
    if (!setup) {
      ok(`${tag} data uji (pelanggan + transaksi contoh)`, false);
      await ctx.close();
      continue;
    }
    const { customer } = setup;
    // Keuntungan semua hutang pelanggan ini yang belum lunas (keadaan hari ini), dihitung dari data tersimpan
    const unpaidProfit = () =>
      page.evaluate((id) => JSON.parse(localStorage.getItem('db.transactions') || '[]').filter((t) => t.customerId === id && t.status === 'VALID' && t.paymentMethod === 'HUTANG' && t.paymentStatus === 'BELUM_LUNAS').reduce((s, t) => s + t.profit, 0), customer.id);
    // Label aksesibilitas kartu pelanggan di Data Pelanggan
    const card = () =>
      page.evaluate((name) => [...document.querySelectorAll('[role=button]')].map((e) => (e.getAttribute('aria-label') || '').replace(/\u2060/g, '')).find((a) => a.startsWith(`${name}, `) && a.includes('Total Pembelian')) || '', customer.name);
    const amount = (label, re) => Number((label.match(re)?.[1] ?? '-1').replace(/\./g, ''));
    const received = (label) => amount(label, /Keuntungan diterima Rp([\d.]+)/);
    const waiting = (label) => amount(label, /keuntungannya Rp([\d.]+) masuk setelah lunas/);

    // 1. Sebelum lunas: B (Aktif) dan A (Selesai) menulis keuntungan menunggu yang sama, di bawah Sisa hutang
    const pendingBefore = await unpaidProfit();
    await open('/y01?periode=q374-B');
    const cardB = await card();
    ok(`${tag} B: "Keuntungannya ${rp(pendingBefore)} masuk setelah lunas" (semua hutang belum lunas)`, waiting(cardB) === pendingBefore, cardB);
    ok(`${tag} B: baris lama "Keuntungan menunggu lunas" / "Lunas sesudah periode ini" tidak ada`, !(await has('Keuntungan menunggu lunas')) && !(await has('Lunas sesudah periode ini')));
    ok(`${tag} B: tautan "Cara hitung keuntungan" di atas "Lihat pembeli tanpa nama"`, await page.evaluate(() => {
      const find = (l) => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l));
      const help = find('Cara hitung keuntungan');
      const anon = find('Lihat pembeli tanpa nama');
      return !!help && (!anon || help.getBoundingClientRect().bottom <= anon.getBoundingClientRect().top + 1);
    }));
    await layout(`${tag} Data Pelanggan B`);
    await press('Cara hitung keuntungan');
    await sleep(700);
    const dialog = await text();
    ok(`${tag} dialog Cara hitung keuntungan: 4 butir + [Mengerti]`, ['Keuntungan diterima: keuntungan dari transaksi yang uangnya sudah diterima penuh (lunas) di periode ini, termasuk transaksi hutang dari periode sebelumnya', 'Transaksi hutang: selama belum lunas, keuntungannya', 'baris “Keuntungannya Rp xxx masuk setelah lunas” adalah keadaan hari ini', 'Berbeda dengan Laporan: di Loyalitas Pelanggan ini', 'Mengerti'].every((s) => dialog.includes(s)));
    await layout(`${tag} dialog Loyalitas`);
    await page.screenshot({ path: `shots/q374-dialog-loyalitas-${mode}-${w}.png` });
    await press('Mengerti');
    await sleep(600);
    ok(`${tag} [Mengerti] menutup dialog`, !(await has('Transaksi hutang: selama belum lunas')));
    await open('/y01?periode=q374-A');
    const cardA = await card();
    ok(`${tag} A (Selesai): keuntungan menunggu sama dengan B (keadaan hari ini)`, waiting(cardA) === pendingBefore, cardA);
    const receivedA = received(cardA);

    // 2. Detail Pelanggan B: hutang lama yang belum lunas ikut di riwayat; Detail Transaksi menulis keterangan Loyalitas
    await open(`/y04?periode=q374-B&pelanggan=${customer.id}`);
    const detail = await text();
    ok(`${tag} Detail B: "Keuntungan diterima" + riwayat "(sebelum periode ini) · Belum lunas"`, detail.includes('Keuntungan diterima') && !detail.includes('Total Keuntungan') && detail.includes('(sebelum periode ini) · Belum lunas'));
    // Log Q-376: [Ubah] (ikon) di samping nama pelanggan, di baris yang sama
    ok(`${tag} Detail B: [Ubah] di samping nama`, await page.evaluate((name) => {
      const edit = document.querySelector('[aria-label="Ubah data pelanggan"]');
      const title = [...document.querySelectorAll('div')].find((d) => d.innerText === name && !d.querySelector('div'));
      if (!edit || !title) return false;
      const e = edit.getBoundingClientRect();
      const n = title.getBoundingClientRect();
      return e.left >= n.right - 1 && e.top < n.bottom && e.bottom > n.top;
    }, customer.name));
    ok(`${tag} Detail B: tautan Cara hitung keuntungan`, await press('Cara hitung keuntungan'));
    await sleep(500);
    await press('Mengerti');
    await sleep(400);
    await layout(`${tag} Detail Pelanggan B`);
    await page.screenshot({ path: `shots/q374-detail-${mode}-${w}.png`, fullPage: true });
    await open('/t13?id=q374-Y');
    // Pembuka bagian ExpandToggle (Log Q-449): label diawali nama bagian di kedua mode
    await press('Bagian untuk pemilik: HPP dan keuntungan');
    await sleep(500);
    ok(`${tag} Detail Transaksi hutang belum lunas: keterangan Loyalitas`, await has('Di Loyalitas Pelanggan, keuntungan ini baru dihitung setelah hutangnya lunas.'));

    // 3. X dilunasi hari ini (periode B), sama seperti payDebt versi web
    await page.evaluate(() => {
      const txs = JSON.parse(localStorage.getItem('db.transactions') || '[]');
      const now = new Date().toISOString();
      const x = txs.find((t) => t.id === 'q374-X');
      const pays = JSON.parse(localStorage.getItem('db.debtPayments') || '[]');
      localStorage.setItem('db.debtPayments', JSON.stringify([...pays, { id: 'q374-pay', transactionId: x.id, paidAt: now, amount: x.total, method: 'TUNAI', mdrFee: 0, kind: 'CICILAN', status: 'VALID' }]));
      localStorage.setItem('db.transactions', JSON.stringify(txs.map((t) => (t.id === x.id ? { ...t, paymentStatus: 'LUNAS', paidOffAt: now } : t))));
    });
    const pendingAfter = await unpaidProfit();
    await open('/y01?periode=q374-B');
    const cardB2 = await card();
    ok(`${tag} B setelah X lunas: Keuntungan diterima +${rp(setup.profit)}, termasuk dari hutang sebelum periode ini`, received(cardB2) === received(cardB) + setup.profit && cardB2.includes(`termasuk ${rp(setup.profit)} dari hutang sebelum periode ini`), `${cardB} → ${cardB2}`);
    ok(`${tag} B setelah X lunas: menunggu tinggal ${rp(pendingAfter)}`, pendingAfter === pendingBefore - setup.profit && (pendingAfter > 0 ? waiting(cardB2) === pendingAfter : waiting(cardB2) === -1), cardB2);
    await page.screenshot({ path: `shots/q374-data-${mode}-${w}.png`, fullPage: true });
    await open('/y01?periode=q374-A');
    const cardA2 = await card();
    ok(`${tag} A setelah X lunas: Keuntungan diterima tetap, menunggu ikut berkurang`, received(cardA2) === receivedA && (pendingAfter > 0 ? waiting(cardA2) === pendingAfter : waiting(cardA2) === -1), cardA2);
    await open('/t13?id=q374-X');
    // Pembuka bagian ExpandToggle (Log Q-449): label diawali nama bagian di kedua mode
    await press('Bagian untuk pemilik: HPP dan keuntungan');
    await sleep(500);
    ok(`${tag} Detail Transaksi hutang lunas: tanpa keterangan Loyalitas`, (await has('Keuntungan')) && !(await has('Di Loyalitas Pelanggan, keuntungan ini')));

    // 4. Laporan: tautan + dialog cara hitung, kata mengikuti mode
    const word = mode === 'klasik' ? 'untung' : 'laba';
    await open('/l01');
    ok(`${tag} Laporan: tautan "Cara hitung ${word}"`, await press(`Cara hitung ${word}`));
    await sleep(700);
    const report = await text();
    const cashCard = mode === 'klasik' ? 'Uang Masuk & Keluar' : 'Arus Kas';
    ok(`${tag} dialog Laporan: hari barang terjual, Piutang, ${cashCard}, SAK EMKM, Loyalitas`, ['hari barang terjual', 'sudah termasuk penjualan hutang', 'Piutang (hutang pelanggan)', `di kartu ${cashCard}`, 'SAK EMKM', 'Berbeda dengan Loyalitas Pelanggan: di Laporan ini', 'tidak bertambah lagi'].every((s) => report.includes(s)));
    await layout(`${tag} dialog Laporan`);
    await page.screenshot({ path: `shots/q374-dialog-laporan-${mode}-${w}.png` });
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');
