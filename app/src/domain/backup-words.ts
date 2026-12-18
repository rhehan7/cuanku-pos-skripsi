/**
 * Istilah cadangan per mode tampilan (pemilik 04/12/2026, Log Q-470).
 * - Klasik (user awam): kata Indonesia yang sudah dikenal dari WhatsApp ("Cadangan chat", "Pulihkan cadangan").
 * - Modern: istilah sebelumnya, "backup" (dan kartu "Restore data", Log Q-471).
 * Teks ditulis sekali dengan istilah Klasik; versi Modern dibuat dari teks itu lewat `toModernBackupWords`, supaya kedua mode
 * tidak perlu dua salinan teks yang bisa tidak sama isinya.
 */

/**
 * Urutan penting: frasa panjang dulu ("Cadangkan data" sebelum "Cadangkan"), "dicadangkan" sebelum kata dasarnya. `\b` =
 * batas kata, jadi kata lain yang kebetulan memuat huruf yang sama tidak ikut berubah.
 */
const MODERN_REPLACEMENTS: readonly [RegExp, string][] = [
  [/Cadangkan & Pulihkan/g, 'Backup & Restore'],
  [/\bCadangkan data\b/g, 'Backup manual'],
  // Judul kartu pemulihan (pemilik 04/12/2026, Log Q-471)
  [/\bPulihkan data\b/g, 'Restore data'],
  // Dialog pemulihan dan tombolnya (pemilik 04/12/2026, Log Q-472): "Pulihkan cadangan?" → "Restore backup data?", tombol
  // [Pulihkan] dan label kartu "…, 4 Des 10.00. Pulihkan" → "Restore" (kata "Pulihkan" di akhir teks)
  [/\bPulihkan cadangan\?/g, 'Restore backup data?'],
  [/\bPulihkan$/g, 'Restore'],
  [/\bBelum pernah dicadangkan\b/g, 'Belum pernah backup'],
  [/\bdicadangkan\b/g, 'di-backup'],
  [/\bCadangkan\b/g, 'Backup'],
  [/\bcadangkan\b/g, 'backup'],
  [/\bCadangan\b/g, 'Backup'],
  [/\bcadangan\b/g, 'backup'],
];

/** Teks berisitilah Klasik ("cadangan") → istilah Modern ("backup"). */
export function toModernBackupWords(text: string): string {
  return MODERN_REPLACEMENTS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}
