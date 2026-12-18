// Fitur 6 Backup & Restore (Log Q-222, Q-323, Q-342), versi web, 393 & 360 × 2 mode, data sendiri:
// tile Dashboard "Belum pernah dicadangkan" (kuning) → B-01 [Buat Cadangan] → file .cuanku terunduh, "Cadangan terakhir: hari ini"
// → data diubah (produk dihapus) → [Pilih File Cadangan] file itu → dialog tegas (isi + tanggal) → [Pulihkan] → data kembali
// persis; file bukan cadangan → dijelaskan; file terpotong → dijelaskan rusak.
import puppeteer from 'puppeteer-core';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const checker = readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const [w, h] of [
  [393, 780],
  [360, 800],
]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    // Istilah cadangan per mode (Log Q-470): teks ditulis dengan istilah Klasik, Modern memakai "backup" (salinan aturan
    // app/src/domain/backup-words.ts, yang punya unit test sendiri)
    const W = (text) =>
      mode !== 'modern'
        ? text
        : [
            [/Cadangkan & Pulihkan/g, 'Backup & Restore'],
            [/\bCadangkan data\b/g, 'Backup manual'],
            [/\bPulihkan data\b/g, 'Restore data'],
            [/\bPulihkan cadangan\?/g, 'Restore backup data?'],
            [/\bPulihkan$/g, 'Restore'],
            [/\bBelum pernah dicadangkan\b/g, 'Belum pernah backup'],
            [/\bdicadangkan\b/g, 'di-backup'],
            [/\bCadangkan\b/g, 'Backup'],
            [/\bcadangkan\b/g, 'backup'],
            [/\bCadangan\b/g, 'Backup'],
            [/\bcadangan\b/g, 'backup'],
          ].reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
    const dir = path.resolve(`unduhan-backup-${mode}-${w}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    page.on('dialog', (d) => d.accept());
    const cdp = await page.createCDPSession();
    // Jendela uji terpisah (context): unduhan diatur per halaman
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
    await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const has = async (s) => (await text()).includes(s);
    const press = (l, exact = false) =>
      page.evaluate(
        (l, exact) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => {
            const a = (e.getAttribute('aria-label') || '').replace(/\u2060/g, '');
            return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
          });
          all.at(-1)?.click();
          return all.length > 0;
        },
        l,
        exact,
      );
    const open = async (p) => {
      await page.goto(`${BASE}${p}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const products = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').filter((p) => !p.archivedAt).map((p) => p.name).sort());
    const choose = async (file) => {
      const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), press(W('Pilih File Cadangan'), true)]);
      await chooser.accept([file]);
      await sleep(1500);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    const before = await products();
    // Data lain ikut diisi (transaksi, pelanggan, hutang) supaya perbandingan mencakup semua data toko di browser
    await open('/t12');
    await press('Isi transaksi contoh');
    await sleep(1200);
    const allData = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith('db.')).sort().map((k) => [k, localStorage.getItem(k)])));
    const allSettings = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith('setting.')).sort().map((k) => [k, localStorage.getItem(k)])));
    const dataBefore = await allData();
    const settingsBefore = await allSettings();
    const dataKeys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('db.') && localStorage.getItem(k) !== '[]').length);

    // Tile Dashboard: belum pernah backup → kuning
    await open('/u01');
    const tile = await page.evaluate((menuName) => [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') || '').find((a) => a.startsWith(menuName)) ?? '', W('Cadangkan & Pulihkan'));
    ok(`${tag} tile Cadangkan & Pulihkan: "Belum pernah dicadangkan"`, tile.includes(W('Belum pernah dicadangkan')), tile);
    await press(W('Cadangkan & Pulihkan'));
    await sleep(1200);
    ok(`${tag} tile → halaman Backup & Restore`, page.url().includes('/b01') && (await has(W('Buat Cadangan'))) && (await has(W('Pilih File Cadangan'))), page.url());
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} B-01`));
    if (w === 393) await page.screenshot({ path: `backup-${mode}.png` });

    // Buat cadangan → unduhan .cuanku → ditanya "sudah tersimpan?" (Log Q-344): [Belum] tidak mencatat, [Sudah tersimpan] mencatat
    await press(W('Buat Cadangan'), true);
    await sleep(2000);
    const files = readdirSync(dir).filter((f) => f.endsWith('.cuanku'));
    // Nama file cadangan manual "Cuanku-Manual-…" sejak Log Q-478 (dulu "Cuanku-Backup-…")
    ok(`${tag} [Buat Cadangan] → file Cuanku-Manual-….cuanku terunduh`, files.length === 1 && /^Cuanku-Manual-\d{4}-\d{2}-\d{2}-\d{4}\.cuanku$/.test(files[0]), files.join(','));
    ok(`${tag} ditanya "File cadangan sudah tersimpan?" + [Simpan lagi]`, (await has(W('File cadangan sudah tersimpan?'))) && (await has('Simpan lagi')));
    await press('Belum', true);
    await sleep(600);
    ok(`${tag} [Belum] → tidak dicatat, dijelaskan`, (await has(W('Cadangan belum tersimpan'))) && (await has(W('Belum pernah dicadangkan'))));
    await press(W('Buat Cadangan'), true);
    await sleep(2000);
    await press('Sudah tersimpan', true);
    await sleep(600);
    ok(`${tag} [Sudah tersimpan] → "Cadangan terakhir: hari ini" + pesan`, (await has(W('Cadangan tercatat'))) && (await has(W('Cadangan terakhir: hari ini'))));
    const backupFile = path.join(dir, files[0] ?? 'tidak-ada');

    // Riwayat backup (Log Q-403): di browser lewat menu Bagikan, jadi tujuannya tidak diketahui
    ok(`${tag} riwayat backup mencatat cadangan tadi`, await has('Menu Bagikan (tujuan tidak tercatat)'));

    // "Cadangan mana yang aman?" → dialog bergambar (Log Q-403)
    await press(W('Cadangan mana yang aman?'));
    await sleep(600);
    ok(`${tag} dialog "Cadangan mana yang aman?": di dalam / di luar HP`, (await has('Di dalam HP')) && (await has('Di luar HP')) && (await has('Ikut hilang bila HP hilang atau rusak.')));
    await press('Mengerti', true);
    await sleep(500);

    // Backup otomatis pindah ke halaman ini (dulu di Pengaturan Toko, Log Q-403): sakelar Aktif/Mati + keterangan (Log Q-404)
    ok(`${tag} bagian Backup otomatis: sakelar mati + keterangan`, (await has(W('Cadangan otomatis'))) && (await has('Dibuat tiap malam saat aplikasi ditutup mulai pukul 20.55')));
    await press(W('Cadangan otomatis'), true);
    await sleep(800);
    // Sakelar di samping judul kartu (Log Q-467); di browser tidak ada bagian Backup malam / Google Drive, jadi buktinya pesan
    ok(`${tag} dinyalakan → pesan menyala`, await has(W('Cadangan otomatis menyala: dibuat tiap malam')));
    await press(W('Cadangan otomatis'), true);
    await sleep(600);
    ok(`${tag} dimatikan → kembali seperti semula`, await has('Dibuat tiap malam saat aplikasi ditutup mulai pukul 20.55'));

    // Pengaturan Toko tidak lagi berisi bagian Cadangan data
    await open('/u02');
    ok(`${tag} Pengaturan Toko tanpa bagian Cadangan data`, !(await has(W('Cadangan otomatis harian'))) && !(await has('Hubungkan Google Drive')));
    await open('/b01');

    // File bukan cadangan → dijelaskan
    const notBackup = path.join(dir, 'foto.jpg');
    writeFileSync(notBackup, Buffer.from([255, 216, 255, 224, 1, 2, 3]));
    await choose(notBackup);
    ok(`${tag} file bukan cadangan → dijelaskan`, await has(W('File ini bukan file cadangan Cuanku')));
    await press('OK', true);
    await sleep(400);
    // File terpotong → rusak
    const cut = path.join(dir, 'terpotong.cuanku');
    const full = readFileSync(backupFile);
    writeFileSync(cut, full.subarray(0, full.length - 20));
    await choose(cut);
    ok(`${tag} file terpotong → dijelaskan rusak`, await has('rusak atau tidak lengkap'));
    await press('OK', true);
    await sleep(400);

    // Data berubah lalu dipulihkan dari file
    await page.evaluate(() => {
      const rows = JSON.parse(localStorage.getItem('db.products') || '[]');
      localStorage.setItem('db.products', JSON.stringify(rows.slice(3)));
      localStorage.setItem('setting.getar', 'mati');
    });
    await open('/b01');
    ok(`${tag} data diubah (3 produk dihapus)`, (await products()).length === before.length - 3);
    await choose(backupFile);
    ok(`${tag} dialog tegas: isi + tanggal + cadangan pengaman`, (await has(W('Pulihkan cadangan?'))) && (await has(`${before.length} produk`)) && (await has('Semua data di HP ini diganti')));
    await press(W('Pulihkan'), true);
    await sleep(2000);
    ok(`${tag} [Pulihkan] → data kembali persis + pesan`, JSON.stringify(await products()) === JSON.stringify(before) && (await has(W('Data dipulihkan dari cadangan'))), `${(await products()).length}`);
    ok(`${tag} SEMUA data toko di browser sama persis dengan saat dicadangkan (${dataKeys} jenis data berisi)`, (await allData()) === dataBefore);
    ok(`${tag} semua pengaturan sama persis dengan saat dicadangkan`, (await allSettings()) === settingsBefore);
    ok(`${tag} pengaturan dikembalikan (getar dihapus karena tidak ada di cadangan)`, (await page.evaluate(() => localStorage.getItem('setting.getar'))) === null);
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
console.log(out.join('\n'));
await browser.close();
