import { Pressable, StyleSheet, View } from 'react-native';

import { formatRupiahDigits, type RupiahEntry } from '@/domain/rupiah';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, numeric, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { BorderLabeled, FieldLabelText, useBorderLabel } from './FieldLabel';
import { pressFeedback } from './feedback';
import { useFieldClear } from './FieldClear';
import { useFieldSurface } from './fieldSurface';
import { Icon } from './Icon';
import { LineIcon } from './LineIcon';

interface RupiahFieldProps {
  label: string;
  required?: boolean;
  entry: RupiahEntry;
  /** Satuan harga di belakang angka, mis. "/kg" atau "/pcs" (Harga Jual). Kosong untuk nominal biasa. */
  suffix?: string;
  /** Kolom sedang diisi: garis tepi primary (C.1/C.3). */
  active?: boolean;
  onPress?: () => void;
  /** Keterangan di bawah kolom; `error` → merah (mis. wajib diisi). */
  message?: string;
  error?: boolean;
  /**
   * `persen`: kolom persen (MDR QRIS), tanpa "Rp", diakhiri "%", angka seperti diketik ("0,7"). `kode`: angka apa adanya
   * tanpa "Rp" dan titik ribuan (Barcode, Keypad Kode, Log Q-532).
   */
  kind?: 'rupiah' | 'persen' | 'kode';
  /** Tulisan redup saat kosong (hanya `kode`, mis. "Contoh: 8991002101234"); kolom uang/persen kosong tampil "0" redup. */
  placeholder?: string;
  /**
   * Terkunci 🔒 (mis. Harga Beli selama Stok Saat Ini masih 0, Log Q-55): tampil seperti kolom terkunci lain (rata, abu-abu,
   * ikon gembok) dengan alasan di `message`. Tetap bisa ditekan supaya `onPress` menjelaskan alasannya ("jangan pernah diam").
   */
  locked?: boolean;
  /** Keterangan tetap tampil di Modern walau kolom tidak aktif (peringatan penting, mis. kembalian sangat besar, Log Q-291). */
  messageAlways?: boolean;
  /** Mengosongkan isi lewat ✕ di kolom (hanya pembanding UAT, Log Q-286 D). */
  onClear?: () => void;
}

/**
 * Kolom uang K-04 (spesifikasi C.3, contoh Fitur 1 §1.4 "Harga Jual * Rp [ 30.500 ]/kg"): bukan keyboard
 * bawaan; menekan kolom membuka Keypad Rupiah. Angka diberi titik ribuan saat diketik; kosong tampil "0" redup.
 * Angka lama yang tersorot (mode ubah) diberi latar, ketikan pertama menggantikannya.
 */
export function RupiahField({ label, required, entry, suffix, active, onPress, message, error, kind = 'rupiah', placeholder, locked, onClear, messageAlways }: RupiahFieldProps) {
  const { mode, t } = useAppTheme();
  const surface = useFieldSurface(!!locked);
  const borderWidth = active || error ? t.border.fieldFocus : t.border.field;
  const empty = entry.text === '';
  const persen = kind === 'persen';
  const kode = kind === 'kode';
  const clear = useFieldClear(locked ? undefined : onClear, empty, label);
  const shown = persen ? entry.text || '0' : kode ? entry.text : formatRupiahDigits(entry.text);
  const after = persen ? '%' : kode ? undefined : suffix;
  // Kode kosong: contoh isian redup dengan huruf biasa (seperti kolom teks), bukan "0" tebal yang bisa dikira isinya
  const isPlaceholder = kode && empty;
  // Pratinjau Log Q-250 A: label di garis tepi atas kolom (Modern, form yang menyalakannya)
  const borderLabel = useBorderLabel();
  // Modern: keterangan di bawah kolom hanya saat kolom aktif, error, atau terkunci (pemilik 17/11/2026, Log Q-257 b), supaya
  // halaman lebih ringkas; Klasik selalu tampil (user awam)
  const showMessage = mode === 'klasik' || active || !!error || !!locked || !!messageAlways;

  return (
    <View style={{ gap: t.space.xs }}>
      {!borderLabel && <FieldLabelText label={label} required={required} />}
      {(() => {
        const box = (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              kode ? `${label}: ${shown || 'kosong'}` : persen ? `${label}: ${shown} persen` : `${label}: Rp${shown}${suffix ? ` ${suffix.replace('/', 'per ')}` : ''}`
            }
            accessibilityHint={locked ? message : persen ? 'Buka keypad untuk mengisi persen' : kode ? 'Buka keypad untuk mengisi angka' : 'Buka keypad untuk mengisi nominal'}
            // Dibacakan "nonaktif" oleh pembaca layar HP, tetapi tetap bisa ditekan untuk menjelaskan alasannya
            accessibilityState={{ disabled: !!locked }}
            onPressIn={() => pressFeedback(mode)}
            onPress={onPress}
            style={[
              styles.box,
              {
                borderRadius: t.radius.field,
                // Terkunci: tanpa garis tepi dan berlatar abu-abu, sama dengan kolom terkunci K-01d
                borderWidth: locked ? 0 : borderWidth,
                borderColor: error ? colors.error : active ? colors.primary : colors.outline,
                backgroundColor: locked ? colors.surfaceContainer : colors.surfaceContainerLowest,
                paddingHorizontal: t.space.md - (locked ? -t.border.field : borderWidth - t.border.field),
              },
              // Pembanding UAT kolom cekung (Klasik, Log Q-284)
              surface,
              clear.pad,
            ]}
          >
            {/* "Rp" selalu tertulis di depan, seperti satuan di kolom jumlah */}
            {kind === 'rupiah' && (
              <AppText color="onSurfaceVariant" style={[styles.affix, { fontSize: t.text.body }]}>
                Rp
              </AppText>
            )}
            <View style={styles.valueWrap}>
              {isPlaceholder ? (
                <AppText color="onSurfaceVariant" style={{ fontSize: t.text.body }} numberOfLines={1}>
                  {placeholder}
                </AppText>
              ) : (
                <AppText
                  style={[
                    styles.value,
                    {
                      fontSize: t.text.section + 2,
                      color: empty || locked ? colors.onSurfaceVariant : colors.onSurface,
                    },
                    entry.replace && !empty && styles.selected,
                    numeric,
                  ]}
                  numberOfLines={1}
                  capped
                >
                  {shown}
                </AppText>
              )}
            </View>
            {after ? (
              <AppText color="onSurfaceVariant" style={[styles.affix, { fontSize: t.text.body }]}>
                {after}
              </AppText>
            ) : null}
            {locked && <Icon name="lock-outline" size={22} color={colors.onSurfaceVariant} />}
          </Pressable>
        );
        // ✕ di atas sisi kanan kolom (tombol tersendiri, bukan di dalam tombol kolom)
        const withClear = clear.button ? (
          <View>
            {box}
            {clear.button}
          </View>
        ) : (
          box
        );
        return borderLabel ? (
          <BorderLabeled label={label} required={required} active={active} error={error} locked={locked}>
            {withClear}
          </BorderLabeled>
        ) : (
          withClear
        );
      })()}
      {message && showMessage ? (
        <View style={[styles.message, { gap: t.space.xs }]} accessibilityLiveRegion="polite">
          {/* Ikon di tengah baris pertama keterangan (Log Q-341) */}
          <LineIcon name={error ? 'alert-circle-outline' : 'information-outline'} color={error ? colors.error : colors.onSurfaceVariant} />
          <AppText variant="caption" color={error ? 'error' : 'onSurfaceVariant'} style={[styles.flex, error && { fontFamily: fonts.bodySemiBold }]}>
            {message}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: size.field,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceContainerLowest,
  },
  affix: { flexShrink: 0 },
  valueWrap: { flex: 1, minWidth: 0, flexDirection: 'row' },
  value: { fontFamily: fonts.bodyBold },
  selected: {
    backgroundColor: colors.primaryContainer,
    color: colors.onPrimaryContainer,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  message: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
});
