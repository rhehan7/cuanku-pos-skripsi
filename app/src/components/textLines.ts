/**
 * Ada kata yang terpatah di antara baris (mis. "Keranjan / g", "Tu / tu / p"). Setiap baris (selain yang terakhir) dicari
 * di tulisan utuhnya: patah wajar bila sesudah baris itu ada spasi, atau baris itu berakhir di spasi / tanda hubung.
 * Tidak memakai spasi di ujung baris saja: Android tidak selalu menyertakannya, sehingga "Catat / Transaksi" dulu
 * dianggap terpatah dan judul Modern dipisah tanpa perlu (temuan pemilik 05/12/2026, Log Q-487).
 */
export function hasBrokenWord(lines: readonly { text: string }[], fullText: string): boolean {
  let cursor = 0;
  for (const line of lines.slice(0, -1)) {
    const piece = line.text.trim();
    if (!piece) continue;
    const start = fullText.indexOf(piece, cursor);
    // Baris tidak bisa dicocokkan dengan tulisannya (mis. huruf diganti sistem): dianggap tidak terpatah
    if (start < 0) return false;
    const end = start + piece.length;
    const next = fullText[end];
    if (!piece.endsWith('-') && next !== undefined && !/\s/.test(next)) return true;
    cursor = end;
  }
  return false;
}
