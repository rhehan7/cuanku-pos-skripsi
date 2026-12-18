import { shoppingEditValues, type ShoppingEditInput } from './ubah-belanja';

// Kopi 10 pcs, Harga Beli Terakhir Rp1.800 (contoh spesifikasi §4.5), belum pernah diubah manual
const kopi: ShoppingEditInput = {
  unit: 'pcs',
  saved: { target: 10, got: 10, gotManual: false, costManual: false, lastPrice: 1_800, estimatedPrice: null },
  isActiveSession: true,
  targetInput: 10,
  gotInput: 10,
  isGotEdited: false,
  costInput: 18_000,
  isCostEdited: false,
};

describe('Ubah Belanja: otomatis sampai diubah manual (§4.5)', () => {
  it('awal: Didapat = Target, Total Biaya = Didapat × Harga Beli Terakhir', () => {
    expect(shoppingEditValues(kopi)).toMatchObject({ target: 10, got: 10, cost: 18_000, gotManual: false, costManual: false });
  });

  it('Target berubah → Didapat dan Total Biaya ikut', () => {
    expect(shoppingEditValues({ ...kopi, targetInput: 12 })).toMatchObject({ target: 12, got: 12, cost: 21_600 });
  });

  it('Didapat diubah sendiri → Total Biaya ikut; Target berubah sesudahnya tidak menimpa Didapat', () => {
    const got8 = { ...kopi, gotInput: 8, isGotEdited: true };
    expect(shoppingEditValues(got8)).toMatchObject({ got: 8, cost: 14_400, gotManual: true });
    expect(shoppingEditValues({ ...got8, targetInput: 15 })).toMatchObject({ target: 15, got: 8, cost: 14_400 });
  });

  it('Didapat yang sudah tersimpan sebagai manual tetap manual saat dibuka lagi', () => {
    const saved = { ...kopi, saved: { ...kopi.saved, got: 7, gotManual: true }, gotInput: 7 };
    expect(shoppingEditValues({ ...saved, targetInput: 20 })).toMatchObject({ target: 20, got: 7, gotManual: true, cost: 12_600 });
  });

  it('Total Biaya diubah sendiri → tidak ditimpa lagi oleh perubahan Target / Didapat', () => {
    const cost = { ...kopi, costInput: 16_000, isCostEdited: true };
    expect(shoppingEditValues({ ...cost, targetInput: 12 })).toMatchObject({ got: 12, cost: 16_000, costManual: true });
    expect(shoppingEditValues({ ...cost, gotInput: 9, isGotEdited: true })).toMatchObject({ got: 9, cost: 16_000 });
  });

  it('tanpa Harga Beli Terakhir dan tanpa perkiraan: Total Biaya selalu dari isian user (kosong = null)', () => {
    const baru: ShoppingEditInput = { ...kopi, unit: 'kg', saved: { ...kopi.saved, target: 2_000, got: 2_000, lastPrice: null }, targetInput: 2_000, gotInput: 2_000, costInput: null };
    expect(shoppingEditValues(baru)).toMatchObject({ autoCost: null, cost: null, costManual: true });
    expect(shoppingEditValues({ ...baru, costInput: 30_000 }).cost).toBe(30_000);
  });

  it('tanpa Harga Beli Terakhir tetapi ada Perkiraan Harga Beli: Total Biaya = Didapat × perkiraan (Log Q-324)', () => {
    // 1,5 kg × Rp14.000/kg = Rp21.000; Rp1 = harga sampel produk baru, dianggap belum ada
    const gula: ShoppingEditInput = {
      ...kopi,
      unit: 'kg',
      saved: { target: 1_500, got: 1_500, gotManual: false, costManual: false, lastPrice: 1, estimatedPrice: 14_000 },
      targetInput: 1_500,
      gotInput: 1_500,
      costInput: 21_000,
    };
    expect(shoppingEditValues(gula)).toMatchObject({ got: 1_500, cost: 21_000 });
    expect(shoppingEditValues({ ...gula, gotInput: 1_250, isGotEdited: true }).cost).toBe(17_500);
    expect(shoppingEditValues({ ...gula, gotInput: 1_000, isGotEdited: true, costInput: 20_000, isCostEdited: true }).cost).toBe(20_000);
  });

  it('Riwayat (kelompok selesai): Target hanya konteks, Didapat otomatis = Didapat tersimpan', () => {
    const riwayat = { ...kopi, isActiveSession: false, saved: { ...kopi.saved, got: 9 }, targetInput: 99 };
    expect(shoppingEditValues(riwayat)).toMatchObject({ target: 10, got: 9, autoGot: 9, cost: 16_200 });
  });
});
