/**
 * Kode seperti "K-04" atau "TRX-261009-0012": setiap tanda hubung diberi penyambung tak terlihat (U+2060),
 * supaya kode tidak dipatah di akhir baris ("(K-" lalu "04)" di baris berikutnya). Kata biasa seperti
 * "minggu-minggu" tetap boleh turun baris di tanda hubungnya.
 */
export function noBreak(code: string): string {
  return code.replace(/-/g, '-⁠');
}

/**
 * Angka dan satuannya ("½ kg", "250 gram", "10 pcs") serta "2 × Rp7.500" disambung spasi tak-terputus (U+00A0), supaya
 * tidak terpatah di akhir baris ("beli ½" lalu "kg" di baris berikutnya; temuan cek tampilan P-05, 02/11/2026).
 */
export function keepUnits(text: string): string {
  return text.replace(/([\d¼½¾]) (kg|gram|pcs)\b/g, '$1\u00A0$2').replace(/([\d¼½¾]) × (?=±?Rp)/g, '$1\u00A0×\u00A0');
}
