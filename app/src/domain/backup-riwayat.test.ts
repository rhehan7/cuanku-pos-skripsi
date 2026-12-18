import { addRecord, backupStatus, HISTORY_KEEP, historyLine, isOffPhone, parseHistory, type BackupRecord } from './backup-riwayat';

const at = (d: number, h = 10, m = 0) => new Date(2026, 10, d, h, m).toISOString();
const now = new Date(2026, 10, 28, 15, 0);
const rec = (d: number, place: BackupRecord['place'], isAuto = false, h = 10): BackupRecord => ({ at: at(d, h), place, isAuto });

describe('Aturan aman (Log Q-403)', () => {
  it('folder HP = hanya di HP; tempat lain di luar HP', () => {
    expect(isOffPhone('folder')).toBe(false);
    for (const place of ['whatsapp', 'whatsapp-business', 'telegram', 'drive', 'lainnya'] as const) expect(isOffPhone(place)).toBe(true);
  });
});

describe('Status tile & halaman Backup', () => {
  it('belum ada apa pun → "Belum pernah dicadangkan", kuning', () => {
    expect(backupStatus([], false, now)).toEqual({ text: 'Belum pernah dicadangkan', place: null, warning: true });
  });
  it('hanya backup otomatis di HP → "Cadangan hanya di HP ini", kuning', () => {
    expect(backupStatus([], true, now)).toEqual({ text: 'Cadangan hanya di HP ini', place: null, warning: true });
  });
  it('hanya disimpan di folder HP → tidak dihitung aman', () => {
    expect(backupStatus([rec(28, 'folder')], false, now)).toEqual({ text: 'Cadangan hanya di HP ini', place: null, warning: true });
  });
  it('salinan aman terakhir menyebut tempatnya, walau ada folder HP yang lebih baru', () => {
    expect(backupStatus([rec(28, 'folder'), rec(27, 'whatsapp')], false, now)).toEqual({ text: 'Cadangan terakhir: kemarin', place: 'di WhatsApp', warning: false });
  });
  it('unggahan otomatis ke Google Drive dihitung aman', () => {
    expect(backupStatus([rec(28, 'drive', true)], true, now)).toEqual({ text: 'Cadangan terakhir: hari ini', place: 'di Google Drive', warning: false });
  });
  it('lebih dari 7 hari → kuning, tempat tetap ditulis', () => {
    expect(backupStatus([rec(19, 'telegram')], false, now)).toEqual({ text: 'Cadangan terakhir: 9 hari lalu', place: 'di Telegram', warning: true });
  });
  it('lewat menu Bagikan (tujuan tidak diketahui) → tanpa baris tempat', () => {
    expect(backupStatus([rec(28, 'lainnya')], false, now).place).toBeNull();
  });
});

describe('Riwayat', () => {
  it('terbaru di depan, dibatasi 30 catatan', () => {
    let list: BackupRecord[] = [];
    for (let i = 0; i < HISTORY_KEEP + 5; i++) list = addRecord(list, { at: new Date(2026, 9, 1 + i).toISOString(), place: 'drive', isAuto: true });
    expect(list).toHaveLength(HISTORY_KEEP);
    expect(list[0].at).toBe(new Date(2026, 9, 35).toISOString());
  });
  it('baris riwayat: tanggal, jam, tempat, keterangan', () => {
    expect(historyLine(rec(28, 'whatsapp', false, 14), now)).toBe('28 Nov 14.00 · WhatsApp');
    expect(historyLine(rec(28, 'drive', true, 7), now)).toBe('28 Nov 07.00 · Google Drive (otomatis)');
    expect(historyLine(rec(27, 'folder', false, 18), now)).toBe('27 Nov 18.00 · Folder HP (hanya di HP)');
    // Tahun lain ditulis tahunnya
    expect(historyLine({ at: new Date(2025, 11, 31, 9, 5).toISOString(), place: 'telegram', isAuto: false }, now)).toBe('31 Des 2025 09.05 · Telegram');
  });
  it('isi tersimpan yang rusak diabaikan, tanpa galat', () => {
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory('bukan json')).toEqual([]);
    expect(parseHistory(JSON.stringify([{ at: at(28), place: 'whatsapp', isAuto: false }, { at: 1, place: 'x' }]))).toEqual([{ at: at(28), place: 'whatsapp', isAuto: false }]);
  });
});

describe('Backup otomatis di HP ikut tercatat (Log Q-418)', () => {
  it('HP ini = hanya di HP; satu catatan otomatis per hari per tempat', () => {
    expect(isOffPhone('hp')).toBe(false);
    const pagi = rec(28, 'hp', true, 7);
    const malam = rec(28, 'hp', true, 21);
    const drive = rec(28, 'drive', true, 7);
    const manual = rec(28, 'whatsapp', false, 9);
    const kemarin = rec(27, 'hp', true, 7);
    // Pembaruan malam menggantikan catatan pagi di tempat yang sama; tempat lain, manual, dan hari lain tetap
    expect(addRecord([manual, drive, pagi, kemarin], malam)).toEqual([malam, manual, drive, kemarin]);
    // Catatan manual tidak pernah menggantikan
    expect(addRecord([manual], rec(28, 'whatsapp', false, 10))).toHaveLength(2);
  });
  it('baris riwayat: "HP ini (otomatis)"; status tetap "Cadangan hanya di HP ini"', () => {
    expect(historyLine(rec(28, 'hp', true, 21), now)).toBe('28 Nov 21.00 · HP ini (otomatis)');
    expect(backupStatus([rec(28, 'hp', true)], true, now)).toEqual({ text: 'Cadangan hanya di HP ini', place: null, warning: true });
  });
});
