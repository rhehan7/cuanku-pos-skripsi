// QRIS untuk uji alur (Log Q-410): aplikasi tidak lagi punya QRIS contoh, jadi uji memasang "foto QRIS toko" langsung di
// penyimpanan browser. Gambarnya pola mirip QR yang sengaja tidak bisa dipindai (dulu assets/qris-contoh.png di aplikasi).
import { readFileSync } from 'node:fs';

const png = readFileSync(new URL('./fixtures/qris-tes.png', import.meta.url)).toString('base64');

/** Nilai kunci `setting.qris` (bentuk sama dengan foto QRIS toko yang dipasang lewat Pengaturan Toko). */
export const QRIS_TES = JSON.stringify({ kind: 'foto', uri: `data:image/png;base64,${png}` });
