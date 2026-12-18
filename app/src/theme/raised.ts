import type { ViewStyle } from 'react-native';

import { colors } from './tokens';

/**
 * Gaya timbul mode Klasik (claymorphism, keputusan pemilik 28/10/2026): komponen yang bisa ditekan tampak
 * seperti tombol fisik, supaya user awam langsung tahu "yang timbul = bisa ditekan; yang rata = informasi".
 * Sisi bawah tipis 2 dp (warna `depth*`) + bayangan samar. Saat ditekan tombol turun 1 dp dan sisinya menipis,
 * seperti tombol yang benar-benar masuk. Revisi pemilik (28/10 dan 29/10/2026): efek timbul tidak perlu kuat,
 * berlaku untuk semua komponen Klasik (sebelumnya sisi bawah 4 dp).
 */
export type Depth = 'neutral' | 'primary' | 'danger' | 'warning';

const DEPTH: Record<Depth, string> = {
  neutral: colors.depthNeutral,
  primary: colors.depthPrimary,
  danger: colors.depthDanger,
  warning: colors.depthWarning,
};

/** Tebal sisi bawah (dp). Ruang di bawah komponen timbul minimal ini supaya tidak menabrak isi di bawahnya. */
export const RAISE = 2;

/**
 * @param border Tebal garis tepi komponen sendiri (dp), dipakai untuk komponen berisi warna gelap (`primary`,
 * `danger`): sisi bawahnya digambar sebagai garis tepi bawah, bukan bayangan. Alasannya, bayangan tidak digambar di
 * bawah komponennya, sehingga di Android tepi komponen dan tepi bayangan sama-sama dihaluskan dan tampak celah terang
 * tipis (terlihat jelas di hijau tua, tidak di putih). Garis tepi bawah menyatu dengan komponennya, tanpa celah.
 */
/**
 * Kolom isian cekung (pembanding UAT Klasik, pemilik 18/11/2026, Log Q-284): bayangan di DALAM sisi atas, seperti lekukan
 * tempat mengisi, kebalikan tombol timbul. Latar tetap putih supaya isi kolom sekontras sekarang.
 */
export function sunken(): ViewStyle {
  return { boxShadow: 'inset 0 4px 6px 0 rgba(0,0,0,0.24), inset 0 1px 2px 0 rgba(0,0,0,0.16)' };
}

export function raised(depth: Depth, pressed: boolean, border = 0): ViewStyle {
  const edge = DEPTH[depth];
  // Berisi warna gelap: sisi bawah sebagai garis tepi bawah; latar terang (putih, kuning) memakai bayangan
  if (depth === 'primary' || depth === 'danger') {
    return pressed
      ? { borderBottomWidth: border + 1, borderBottomColor: edge, transform: [{ translateY: RAISE - 1 }] }
      : { borderBottomWidth: border + RAISE, borderBottomColor: edge, boxShadow: '0 2px 4px 0 rgba(0,0,0,0.06)' };
  }
  return pressed
    ? {
        transform: [{ translateY: RAISE - 1 }],
        boxShadow: `0 1px 0 0 ${edge}, inset 0 2px 3px 0 rgba(0,0,0,0.10)`,
      }
    : {
        // Sisi bawah tipis = kesan timbul secukupnya; bayangan sebar samar (revisi pemilik: tidak perlu kuat)
        boxShadow: `0 ${RAISE}px 0 0 ${edge}, 0 2px 4px 0 rgba(0,0,0,0.06)`,
      };
}
