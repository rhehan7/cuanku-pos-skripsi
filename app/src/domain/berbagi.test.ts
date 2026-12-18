import { availableMessageTargets, availableShareTargets, backupSaveTargets, chatFallbackBefore, chatFallbackNote, FOLDER_TARGET, shareErrorCode, shareErrorMessage, whatsappChatTarget } from './berbagi';

describe('Tujuan simpan file (Log Q-344 (3))', () => {
  it('hanya aplikasi yang terpasang, urutan tetap, folder HP selalu terakhir', () => {
    expect(availableShareTargets(['org.telegram.messenger', 'com.whatsapp', 'com.lain']).map((t) => t.id)).toEqual(['whatsapp', 'telegram', 'folder']);
    expect(availableShareTargets(['com.google.android.apps.docs', 'com.whatsapp.w4b', 'com.whatsapp']).map((t) => t.id)).toEqual([
      'whatsapp-business',
      'whatsapp',
      'drive',
      'folder',
    ]);
  });
  it('tanpa aplikasi pilihan: tetap bisa simpan di folder HP', () => {
    expect(availableShareTargets([])).toEqual([FOLDER_TARGET]);
  });
});

describe('Nota pesanan langsung ke chat WhatsApp pelanggan (Log Q-359)', () => {
  it('nomor 08… → 628…@s.whatsapp.net, WhatsApp Business diutamakan', () => {
    expect(whatsappChatTarget('0812-3456-7890', ['com.whatsapp', 'com.whatsapp.w4b'])).toEqual({ packageName: 'com.whatsapp.w4b', jid: '6281234567890@s.whatsapp.net' });
    expect(whatsappChatTarget('+62 812 3456 7890', ['com.whatsapp'])).toEqual({ packageName: 'com.whatsapp', jid: '6281234567890@s.whatsapp.net' });
  });
  it('tanpa nomor, nomor terlalu pendek, atau tanpa WhatsApp → menu berbagi biasa (null)', () => {
    expect(whatsappChatTarget(null, ['com.whatsapp'])).toBeNull();
    expect(whatsappChatTarget('', ['com.whatsapp'])).toBeNull();
    expect(whatsappChatTarget('08123', ['com.whatsapp'])).toBeNull();
    expect(whatsappChatTarget('081234567890', ['org.telegram.messenger'])).toBeNull();
  });
});

describe('Pesan kegagalan berbagi', () => {
  it('kode dari modul native dikenali; selain itu GAGAL', () => {
    expect(shareErrorCode({ code: 'TIDAK_TERPASANG' })).toBe('TIDAK_TERPASANG');
    expect(shareErrorCode({ code: 'ERR_LAIN' })).toBe('GAGAL');
    expect(shareErrorCode(new Error('x'))).toBe('GAGAL');
  });
  it('dibatalkan user: tanpa pesan; lainnya menjelaskan + jalan keluar', () => {
    expect(shareErrorMessage('BATAL', 'Telegram')).toBeNull();
    expect(shareErrorMessage('TIDAK_TERPASANG', 'Telegram')).toBe('Telegram tidak bisa dibuka di HP ini. Pilih tujuan lain.');
    expect(shareErrorMessage('GAGAL', 'Google Drive')).toBe('Tidak bisa mengirim ke Google Drive. Coba lagi, atau pilih tujuan lain.');
  });
});

describe('Nota pesanan bila chat tidak bisa dibuka langsung (Log Q-386)', () => {
  it('hanya aplikasi pesan yang terpasang (tanpa Drive dan folder)', () => {
    expect(availableMessageTargets(['com.google.android.apps.docs', 'org.telegram.messenger', 'com.whatsapp.w4b']).map((t) => t.id)).toEqual(['whatsapp-business', 'telegram']);
    expect(availableMessageTargets([])).toEqual([]);
  });
  it('alasan: tanpa nomor, tanpa WhatsApp, atau bisa langsung', () => {
    expect(chatFallbackBefore(null, ['com.whatsapp'])).toBe('TANPA_NOMOR');
    expect(chatFallbackBefore('081234567890', ['org.telegram.messenger'])).toBe('TANPA_WHATSAPP');
    expect(chatFallbackBefore('081234567890', ['com.whatsapp'])).toBeNull();
    expect(chatFallbackNote('TANPA_NOMOR')).toContain('No. HP pelanggan belum diisi');
  });
});

describe('Tujuan simpan cadangan: Google Drive selalu ada (Log Q-403)', () => {
  const withDriveApp = availableShareTargets(['com.whatsapp', 'com.google.android.apps.docs']);
  const withoutDriveApp = availableShareTargets(['com.whatsapp']);
  it('Drive dihubungkan → unggah langsung, menggantikan aplikasi Drive, sebelum folder HP', () => {
    expect(backupSaveTargets(withDriveApp, { isConnected: true, isSupported: true }).map((t) => t.id)).toEqual(['whatsapp', 'drive-akun', 'folder']);
    expect(backupSaveTargets(withoutDriveApp, { isConnected: true, isSupported: true }).find((t) => t.id === 'drive-akun')?.disabledReason).toBeUndefined();
  });
  it('belum dihubungkan tetapi aplikasi Drive ada → tetap aplikasi Drive', () => {
    expect(backupSaveTargets(withDriveApp, { isConnected: false, isSupported: true }).map((t) => t.id)).toEqual(['whatsapp', 'drive', 'folder']);
  });
  it('belum dihubungkan dan tanpa aplikasi Drive → abu-abu dengan alasan', () => {
    const drive = backupSaveTargets(withoutDriveApp, { isConnected: false, isSupported: true }).find((t) => t.id === 'drive-akun');
    expect(drive?.disabledReason).toMatch(/hubungkan Google Drive/);
    expect(backupSaveTargets(withoutDriveApp, { isConnected: false, isSupported: false }).find((t) => t.id === 'drive-akun')?.disabledReason).toMatch(/tidak bisa dipakai/);
  });
});
