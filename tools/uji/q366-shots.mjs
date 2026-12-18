// Q-366: screenshot kelompok Bantuan di Pengaturan Toko (393×780 & 360×800, Klasik + Modern) + halaman CMS Laporan
// kesalahan (dengan satu laporan contoh sementara). Butuh Metro + Docker + CMS. Data sementara dihapus di akhir.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import puppeteer from 'puppeteer-core';

const SERVER = new URL('../../server/', import.meta.url);
const psql = (q) => execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'cuanku', '-d', 'cuanku_cms', '-qAtc', q], { windowsHide: true, cwd: SERVER }).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
    await sleep(1200);
    // Gulir sampai kelompok Bantuan terlihat di bawah
    await page.evaluate(() => [...document.querySelectorAll('[aria-label="Kirim laporan kesalahan"]')].at(-1)?.scrollIntoView({ block: 'end' }));
    await sleep(500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(`${mode} @${w}: melebar ke samping ${wide}`);
    await page.screenshot({ path: `tools/uji/q366-${mode}-${w}.png` });
    await ctx.close();
  }
}
const adminId = psql('SELECT id FROM admins ORDER BY created_at LIMIT 1');
const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
psql(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES ('${adminId}', '${hash}', now() + interval '10 minutes')`);
const [storeId, deviceId] = psql("SELECT store_id || '|' || id FROM devices ORDER BY registered_at LIMIT 1").split('|');
const clientId = `contoh-${Date.now()}`;
if (deviceId)
  psql(`INSERT INTO error_reports (store_id, device_id, client_id, occurred_at, kind, screen, message, stack, app_version, device_model)
        VALUES ('${storeId}', '${deviceId}', '${clientId}', now(), 'halaman', '/t05', 'Cannot read properties of undefined (reading ''price'')', 'TypeError: Cannot read properties of undefined\n    at CartRow (KeranjangScreen.tsx:120)', '1.0.0', 'Xiaomi M2010J19SG')`);
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 860 });
  await page.setCookie({ name: 'cuanku_cms_session', value: token, domain: 'localhost', path: '/', httpOnly: true });
  await page.goto('http://localhost:3000/laporan-kesalahan', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.screenshot({ path: 'tools/uji/q366-cms.png' });
} finally {
  psql(`DELETE FROM error_reports WHERE client_id = '${clientId}'`);
  psql(`DELETE FROM admin_sessions WHERE token_hash = '${hash}'`);
  await browser.close();
}
