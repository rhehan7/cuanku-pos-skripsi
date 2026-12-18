import { createContext, useContext, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts } from '@/theme/tokens';
import { AppText } from './AppText';

/**
 * Label kolom isian menempel di garis tepi atas kolomnya (tidak berpindah-pindah), bukan di atas kolom (Log Q-250 A):
 * **semua kolom Modern** (pemilik 17/11/2026, Log Q-258). Klasik tetap label di atas kolom; label garis tepi Klasik hanya
 * pembanding UAT (`klasik: true`, Log Q-253), karena perlu diuji ke user awam mana yang lebih jelas. `off` = matikan di
 * dalam bagian tertentu. Tanpa penyedia = aturan bawaan (Modern menyala, Klasik mati).
 */
export const BorderLabelContext = createContext<{ klasik?: boolean; off?: boolean } | null>(null);

/** Label di garis tepi berlaku di kolom ini: Modern selalu (kecuali dimatikan), Klasik hanya di pembanding UAT. */
export function useBorderLabel(): boolean {
  const ctx = useContext(BorderLabelContext);
  const { mode } = useAppTheme();
  if (ctx?.off) return false;
  return mode !== 'klasik' || !!ctx?.klasik;
}

/** Label di atas kolom (bawaan Klasik): Klasik "(wajib diisi)", Modern * merah (Log Q-80 c, K-01 v2). */
export function FieldLabelText({ label, required, onLayout }: { label: string; required?: boolean; onLayout?: (event: LayoutChangeEvent) => void }) {
  const { mode } = useAppTheme();
  const klasik = mode === 'klasik';
  return (
    <AppText variant="bodyStrong" onLayout={onLayout}>
      {label}
      {required ? (
        klasik ? (
          <AppText variant="body" color="onSurfaceVariant">{' (wajib diisi)'}</AppText>
        ) : (
          <AppText variant="bodyStrong" color="error">{' *'}</AppText>
        )
      ) : null}
    </AppText>
  );
}

/**
 * Kolom dengan label di garis tepi atasnya (Log Q-250 A, Q-253). Ruang setengah tinggi label disediakan di atas kolom,
 * lalu label diletakkan tepat di garis tepinya; latarnya dua warna: separuh atas tembus pandang (latar apa pun di
 * belakang kolom: halaman, kartu, dialog, lembar bawah), separuh bawah warna kolom yang menutup garis tepi di belakang
 * label. Warna label mengikuti keadaan kolom: aktif = hijau, error = merah. Label hanya hiasan bagi pembaca layar: kolomnya
 * sudah menyebut labelnya. Kolom terkunci (tanpa garis tepi) memakai label kecil di atas kolom.
 */
export function BorderLabeled({
  label,
  required,
  active,
  error,
  locked,
  children,
}: {
  label: string;
  required?: boolean;
  active?: boolean;
  error?: boolean;
  locked?: boolean;
  children: ReactNode;
}) {
  const { mode, t } = useAppTheme();
  // Tinggi label sebenarnya (huruf HP bisa diperbesar): ruang di atas kolom = setengahnya. Awal = perkiraan dari ukuran huruf
  const [labelHeight, setLabelHeight] = useState(Math.round((mode === 'klasik' ? t.text.body : t.text.caption) * 1.4));
  const color = error ? colors.error : active ? colors.primary : mode === 'klasik' ? colors.onSurface : colors.onSurfaceVariant;
  if (locked) {
    return (
      <View style={{ gap: 2 }}>
        <SmallLabel label={label} required={required} color={color} />
        {children}
      </View>
    );
  }
  return (
    <View style={{ paddingTop: Math.round(labelHeight / 2) }}>
      {children}
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        onLayout={(event) => {
          const measuredHeight = Math.round(event.nativeEvent.layout.height);
          if (measuredHeight !== labelHeight) setLabelHeight(measuredHeight);
        }}
        style={{ position: 'absolute', top: 0, left: t.space.md - 4, maxWidth: '85%', paddingHorizontal: 4 }}
      >
        {/* Separuh bawah berwarna kolom, mulai TEPAT di garis tepi atas kolom: nilainya sama persis dengan isian atas pembungkus
            (Math.round(labelHeight / 2)), jadi pembulatan pikselnya sama dan tidak ada garis tipis. Sebelumnya mulai 1 dp di atas
            garis tepi: di HP pemilik latar putih tampak melebihi kolom di atas kartu berwarna (18/11/2026, Log Q-273 h).
            Separuh atas tembus pandang */}
        <View style={{ position: 'absolute', left: 0, right: 0, top: Math.round(labelHeight / 2), bottom: 0, backgroundColor: colors.surfaceContainerLowest }} />
        <SmallLabel label={label} required={required} color={color} singleLine />
      </View>
    </View>
  );
}

/**
 * Label gaya garis tepi (dipakai juga untuk kolom terkunci dan pilihan seperti Satuan, supaya satu gaya). Klasik
 * (pembanding UAT): huruf isi tebal ukuran biasa + "(wajib diisi)" (user awam, B.4); Modern: huruf kecil + * merah.
 */
/**
 * `singleLine`: label yang menumpang garis tepi atas kolom tetap satu baris dan hurufnya mengecil bila terlalu panjang. Bila
 * turun 2 baris, separuh bawahnya masuk ke kotak dan menutupi isi kolom ("Jumlah dibayar (dari total Rp42.000)" Bayar Hutang
 * Modern 360×640 huruf 1,3, uji 06/12/2026, Log Q-498).
 */
function SmallLabel({ label, required, color, singleLine }: { label: string; required?: boolean; color?: string; singleLine?: boolean }) {
  const { mode } = useAppTheme();
  const fit = singleLine ? ({ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 } as const) : null;
  if (mode === 'klasik') {
    return (
      <AppText variant="bodyStrong" {...fit} style={{ color: color ?? colors.onSurface }}>
        {label}
        {required ? <AppText variant="caption" color="onSurfaceVariant">{' (wajib diisi)'}</AppText> : null}
      </AppText>
    );
  }
  return (
    <AppText variant="caption" {...fit} style={{ color: color ?? colors.onSurfaceVariant, fontFamily: fonts.bodySemiBold }}>
      {label}
      {required ? <AppText variant="caption" color="error">{' *'}</AppText> : null}
    </AppText>
  );
}

/**
 * Judul pilihan yang bukan kolom (mis. Satuan [pcs · berat]): bila label garis tepi berlaku memakai label kecil yang sama
 * dengan kolom lain (satu gaya di satu form); selain itu label biasa di atas.
 */
export function ChoiceLabel({ label, required }: { label: string; required?: boolean }) {
  return useBorderLabel() ? <SmallLabel label={label} required={required} /> : <FieldLabelText label={label} required={required} />;
}
