// Uji alur P-12 Kelola Kategori (+ jalur dari P-04/P-06), 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(180000);
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const press = (label, role = 'button', exact = false) =>
      page.evaluate(
        (l, r, x) => {
          const el = [...document.querySelectorAll(`[role=${r}]`)].filter((e) => e.offsetParent !== null).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l)));
          el?.click();
          return !!el;
        },
        label,
        role,
        exact,
      );
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      await hnd.type(value);
      await sleep(200);
    };
    const waitText = async (s, ms = 4000) => {
      for (let i = 0; i < ms / 200; i++) {
        if ((await text()).includes(s)) return true;
        await sleep(200);
      }
      return false;
    };
    const rowLabels = () => page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '').filter((l) => / produk$/.test(l) && (l.includes('Dipakai') || l.includes('Belum dipakai'))));
    const sheet = async (row, action) => {
      await press(`${row}, `);
      await sleep(700);
      await press(action, 'button', true);
      await sleep(800);
    };

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await page.evaluate(() => {
      const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
      if (s) s.scrollTop = s.scrollHeight;
    });
    await sleep(300);
    await press('Isi 13 produk contoh');
    await sleep(900);

    // 1. Daftar
    await page.goto(`${BASE}/p12`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    let rows = await rowLabels();
    ok(`${tag} daftar 5 kategori + jumlah produk, urut nama`, rows.join('|') === 'Kebutuhan Rumah, Dipakai 1 produk|Makanan Ringan, Dipakai 1 produk|Minuman, Dipakai 4 produk|Rokok, Dipakai 1 produk|Sembako, Dipakai 6 produk', rows.join(' | '));
    ok(`${tag} keterangan jumlah`, (await text()).includes('5 kategori, urut nama.'));
    const hasSearch = () => page.evaluate(() => [...document.querySelectorAll('input')].some((e) => e.getAttribute('aria-label') === 'Cari kategori' && e.offsetParent !== null));
    ok(`${tag} 5 kategori → tanpa kolom cari`, !(await hasSearch()));
    await layout(`${tag} P-12 daftar`);
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-daftar.png` });

    // 2. Tambah
    await press('Tambah Kategori', 'button', true);
    await sleep(800);
    await typeInto('Nama kategori', ' minuman ');
    await press('Simpan Kategori', 'button', true);
    await sleep(500);
    ok(`${tag} tambah nama yang ada → "sudah ada di daftar"`, (await text()).includes('Kategori ini sudah ada di daftar.'));
    await typeInto('Nama kategori', 'Bumbu Dapur');
    await press('Simpan Kategori', 'button', true);
    ok(`${tag} tambah Bumbu Dapur → pesan + belum dipakai`, (await waitText('Kategori Bumbu Dapur ditambahkan.')) && (await rowLabels()).includes('Bumbu Dapur, Belum dipakai produk'));

    // 3. Ubah nama
    await sheet('Bumbu Dapur', 'Ubah Nama Kategori');
    ok(`${tag} dialog ubah nama berisi nama lama`, await page.evaluate(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Nama kategori')?.value === 'Bumbu Dapur'));
    await press('Simpan', 'button', true);
    ok(`${tag} nama tidak diubah → dijelaskan`, await waitText('Nama kategori tidak berubah.'));
    await sheet('Bumbu Dapur', 'Ubah Nama Kategori');
    await typeInto('Nama kategori', 'SEMBAKO');
    await press('Simpan', 'button', true);
    await sleep(500);
    ok(`${tag} ubah ke nama kategori lain → error`, (await text()).includes('Nama ini sudah dipakai kategori lain. Pakai nama lain.'));
    await typeInto('Nama kategori', 'Bumbu Masak');
    await press('Simpan', 'button', true);
    ok(`${tag} ubah nama berhasil`, (await waitText('Nama kategori diubah menjadi Bumbu Masak.')) && (await rowLabels()).includes('Bumbu Masak, Belum dipakai produk'));
    await sheet('Rokok', 'Ubah Nama Kategori');
    // Modern: keterangan kolom tampil saat kolom aktif (Log Q-257 b)
    await page.evaluate((l) => [...document.querySelectorAll('input')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l))?.focus(), 'Nama kategori');
    await sleep(300);
    ok(`${tag} kategori dipakai: keterangan jumlah produk ikut berganti`, (await text()).includes('Nama baru langsung dipakai di 1 produk.'));
    await layout(`${tag} dialog ubah nama`);
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-ubah.png` });
    await typeInto('Nama kategori', 'Rokok & Korek');
    await press('Simpan', 'button', true);
    await sleep(800);

    // 4. Hapus yang tidak dipakai
    await sheet('Bumbu Masak', 'Hapus Kategori');
    ok(`${tag} tidak dipakai → "Hapus Kategori?"`, (await text()).includes('“Bumbu Masak” akan dihapus dari daftar kategori.'));
    await press('Hapus', 'button', true);
    ok(`${tag} hapus → pesan + hilang`, (await waitText('Kategori Bumbu Masak dihapus.')) && !(await rowLabels()).some((l) => l.startsWith('Bumbu Masak')));
    const archived = await page.evaluate(() => JSON.parse(localStorage.getItem('db.categories') || '[]').find((c) => c.name === 'Bumbu Masak'));
    ok(`${tag} kategori diarsip, bukan dihapus`, !!archived?.archivedAt);

    // 5. Masih dipakai: 6 produk → 5 tombol + sisanya
    await sheet('Sembako', 'Hapus Kategori');
    let t = await text();
    const editBtns = await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '').filter((l) => l.startsWith('Edit ')));
    ok(`${tag} dipakai 6 produk → "Belum Bisa Dihapus" + 5 tombol + sisa`, t.includes('Kategori Belum Bisa Dihapus') && t.includes('“Sembako” masih dipakai 6 produk. Pindahkan produknya dulu ke kategori lain lewat Edit Produk.') && editBtns.length === 5 && t.includes('Dan 1 produk lainnya.'), editBtns.join(', '));
    await layout(`${tag} dialog belum bisa dihapus`);
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-dipakai.png` });
    await press('OK', 'button', true);
    await sleep(600);

    // 6. Pindahkan produk lewat Edit Produk, lalu hapus; nama yang dihapus boleh dipakai lagi
    await sheet('Rokok & Korek', 'Hapus Kategori');
    await press('Edit Rokok Filter 12', 'button', true);
    await sleep(1800);
    ok(`${tag} [Edit produk] → Edit Produk`, page.url().includes('/p06') && (await text()).includes('Edit Produk'), page.url());
    await press('Kategori');
    await sleep(700);
    await press('Minuman', 'radio');
    await sleep(500);
    await press('Simpan Perubahan', 'button', true);
    await sleep(1800);
    ok(`${tag} simpan → kembali ke P-12, jumlah terbaru`, page.url().endsWith('/p12') && (await rowLabels()).includes('Rokok & Korek, Belum dipakai produk') && (await rowLabels()).includes('Minuman, Dipakai 5 produk'), page.url());
    await sheet('Rokok & Korek', 'Hapus Kategori');
    await press('Hapus', 'button', true);
    ok(`${tag} setelah produknya dipindah → bisa dihapus`, await waitText('Kategori Rokok & Korek dihapus.'));
    await press('Tambah Kategori', 'button', true);
    await sleep(800);
    await typeInto('Nama kategori', 'Rokok & Korek');
    await press('Simpan Kategori', 'button', true);
    ok(`${tag} nama kategori yang dihapus dipakai lagi`, await waitText('Kategori Rokok & Korek ditambahkan.'));

    // 7. Dari Tambah Produk: [Ubah daftar kategori] → P-12; kategori terpilih yang dihapus dikosongkan + dijelaskan
    await page.goto(`${BASE}/p04`, { waitUntil: 'networkidle0' });
    await sleep(1500);
    await press('Kategori');
    await sleep(700);
    ok(`${tag} sheet Pilih kategori: dua tombol bawah`, (await text()).includes('Tambah kategori baru') && (await text()).includes('Ubah daftar kategori'));
    await layout(`${tag} sheet Pilih kategori`);
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-sheet.png` });
    await press('Rokok & Korek', 'radio');
    await sleep(500);
    await press('Kategori');
    await sleep(700);
    await press('Ubah daftar kategori', 'button', true);
    await sleep(1500);
    ok(`${tag} [Ubah daftar kategori] → P-12`, page.url().endsWith('/p12'), page.url());
    await sheet('Rokok & Korek', 'Hapus Kategori');
    await press('Hapus', 'button', true);
    await sleep(800);
    await page.goBack();
    await sleep(1500);
    t = await text();
    ok(`${tag} kembali ke P-04: kategori terhapus dikosongkan + dijelaskan`, page.url().endsWith('/p04') && t.includes('Kategori yang dipilih sudah dihapus. Pilih kategori lagi.') && t.includes('Pilih kategori'), page.url());

    // 8. Pencarian (lebih dari 8 kategori) di P-12 dan di Pilih kategori; [Tambah kategori baru] tombol utama
    await page.goto(`${BASE}/p12`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await page.evaluate(() => {
      const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
      if (s) s.scrollTop = s.scrollHeight;
    });
    await sleep(300);
    await press('Isi 8 kategori contoh');
    await sleep(900);
    ok(`${tag} 12 kategori → kolom cari muncul`, (await hasSearch()) && (await text()).includes('12 kategori, urut nama.'));
    await typeInto('Cari kategori', 'ro');
    await sleep(400);
    t = await text();
    ok(`${tag} P-12 cari "ro" → Roti & Kue saja`, t.includes('1 kategori cocok dengan “ro”') && (await rowLabels()).join('|') === 'Roti & Kue, Belum dipakai produk', (await rowLabels()).join(', '));
    await layout(`${tag} P-12 cari`);
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-cari.png` });
    await typeInto('Cari kategori', 'kerupuk');
    await sleep(400);
    ok(`${tag} P-12 tidak ketemu → pesan + 2 tombol`, (await text()).includes('Kategori tidak ditemukan'));
    await press('Tambah sebagai kategori baru', 'button', true);
    await sleep(800);
    ok(`${tag} [Tambah sebagai kategori baru] → dialog berisi ketikan`, await page.evaluate(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Nama kategori')?.value === 'kerupuk'));
    await press('Batal', 'button', true);
    await sleep(500);
    await page.goto(`${BASE}/p04`, { waitUntil: 'networkidle0' });
    await sleep(1500);
    await press('Kategori');
    await sleep(800);
    ok(`${tag} Pilih kategori: kolom cari muncul`, await hasSearch());
    const look = await page.evaluate(() => {
      const st = (l) => {
        const e = [...document.querySelectorAll('[role=button]')].find((x) => x.getAttribute('aria-label') === l && x.offsetParent !== null);
        if (!e) return null;
        const c = getComputedStyle(e);
        return { bg: c.backgroundColor, border: c.borderTopColor };
      };
      return { tambah: st('Tambah kategori baru'), ubah: st('Ubah daftar kategori'), simpan: st('Simpan Produk') };
    });
    const lebar = await page.evaluate(() => ['Tambah kategori baru', 'Ubah daftar kategori'].map((l) => Math.round([...document.querySelectorAll('[role=button]')].find((x) => x.getAttribute('aria-label') === l && x.offsetParent !== null).getBoundingClientRect().width)));
    // Q-123 (menggantikan Q-53): [Tambah kategori baru] tombol utama terisi (= warna tombol utama [Simpan]), [Ubah daftar
    // kategori] bergaris berlatar putih; sama lebar
    ok(`${tag} [Tambah kategori baru] terisi, [Ubah daftar kategori] bergaris, sama lebar (Q-123)`, look.tambah.bg === look.simpan.bg && look.ubah.bg !== look.simpan.bg && look.ubah.border === look.tambah.border && lebar[0] === lebar[1], JSON.stringify({ look, lebar }));
    t = await text();
    ok(`${tag} keterangan belum mengetik: Klasik cara memakai saja, Modern tanpa keterangan`, !t.includes('kategori, urut nama.') && (mode === 'klasik') === t.includes('Ketik nama untuk mencari, atau pilih langsung dari daftar di bawah.'));
    // Tiru keyboard HP: ruang sheet dipendekkan 330 px dari bawah (ukuran layar tetap), judul + kolom cari harus tetap terlihat
    const kb = await page.evaluate(() => {
      const input = [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Cari kategori');
      let root = input;
      while (root && getComputedStyle(root).position !== 'fixed') root = root.parentElement;
      if (!root) return null;
      root.style.bottom = '330px';
      root.style.height = 'auto';
      return true;
    });
    await sleep(500);
    const pos = await page.evaluate(() => {
      const input = [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Cari kategori');
      const title = [...document.querySelectorAll('[role=heading]')].find((e) => e.innerText.trim() === 'Pilih kategori');
      return { input: Math.round(input.getBoundingClientRect().top), title: title ? Math.round(title.getBoundingClientRect().top) : null, bottom: Math.round(input.getBoundingClientRect().bottom), space: window.innerHeight - 330 };
    });
    ok(`${tag} keyboard muncul: judul + kolom cari tetap terlihat di atas keyboard`, kb && pos.title >= 0 && pos.input > 0 && pos.bottom < pos.space, JSON.stringify(pos));
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-keyboard.png` });
    await page.evaluate(() => {
      const input = [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Cari kategori');
      let root = input;
      while (root && getComputedStyle(root).position !== 'fixed') root = root.parentElement;
      if (root) {
        root.style.bottom = '';
        root.style.height = '';
      }
    });
    await sleep(300);
    await typeInto('Cari kategori', 'gas');
    await sleep(400);
    const radios = await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].filter((e) => e.offsetParent !== null).map((e) => e.getAttribute('aria-label') || e.innerText).filter((l) => !/^(pcs|berat),/.test(l)));
    ok(`${tag} Pilih kategori cari "gas" → Gas & Air Galon saja`, radios.length === 1 && radios[0].includes('Gas & Air Galon'), radios.join(', '));
    t = await text();
    ok(`${tag} keterangan saat mencari`, t.includes('1 kategori cocok dengan “gas”.') && (mode === 'klasik') === t.includes('Tekan kategori untuk memilihnya.'));
    await layout(`${tag} sheet cari`);
    if (w === 393) await page.screenshot({ path: `shots/p12-${mode}-393-sheetcari.png` });
    await typeInto('Cari kategori', 'kerupuk');
    await sleep(400);
    ok(`${tag} Pilih kategori tidak ketemu → ajakan tambah`, (await text()).includes('Tidak ada kategori “kerupuk”. Tekan Tambah kategori baru untuk membuatnya.'));
    await press('Tambah kategori baru', 'button', true);
    await sleep(800);
    ok(`${tag} [Tambah kategori baru] → dialog berisi ketikan`, await page.evaluate(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Nama kategori')?.value === 'kerupuk'));
    await press('Batal', 'button', true);
    await sleep(500);
    await press('Kategori');
    await sleep(800);
    ok(`${tag} buka lagi: ketikan cari sudah bersih`, await page.evaluate(() => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === 'Cari kategori')?.value === ''));
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();
