import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, numeric, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { BorderLabeled, FieldLabelText, useBorderLabel } from './FieldLabel';
import { useFieldSurface } from './fieldSurface';
import { clearFocusArea, setFocusArea } from './focusArea';
import { pressFeedback } from './feedback';
import { Icon } from './Icon';
import { LineIcon } from './LineIcon';
import { noFocusRing } from './layout';

export type FieldState = 'normal' | 'active' | 'error' | 'locked';

interface FieldProps {
  label: string;
  required?: boolean;
  value?: string;
  placeholder?: string;
  /** Satuan di kanan kolom, misalnya "/pcs". */
  suffix?: string;
  state?: FieldState;
  /** Kolom pilihan (picker): ada ikon ▼. */
  picker?: boolean;
  /** Nilai uang/jumlah: angka sama lebar. */
  num?: boolean;
  /** Pesan error (state error) atau keterangan (misalnya untuk kolom terkunci). */
  message?: string;
  /**
   * Keterangan tetap tampil di Modern walau kolom belum ditekan, untuk keterangan yang harus terbaca sebelum mengisi (mis.
   * "Wajib diisi …", pemilik 21/11/2026, Log Q-347). Sama dengan RupiahField `messageAlways` (Log Q-291).
   */
  messageAlways?: boolean;
  /** Kolom teks biasa memakai keyboard bawaan. Kolom angka/uang tidak: dibuka lewat onPress → Keypad (spesifikasi C). */
  onChangeText?: (text: string) => void;
  /** Kolom teks selesai diketik (pindah kolom / keyboard ditutup), mis. untuk menyimpan otomatis. */
  onBlur?: () => void;
  onPress?: () => void;
  /** Pengaturan keyboard bawaan untuk kolom teks, mis. huruf besar dan tanpa koreksi otomatis (kode aktivasi). */
  inputProps?: Pick<
    TextInputProps,
    'autoCapitalize' | 'autoCorrect' | 'autoComplete' | 'keyboardType' | 'onSubmitEditing' | 'returnKeyType' | 'autoFocus' | 'maxLength' | 'onFocus'
  >;
}

export const TAP_TO_FILL = 'Ketuk untuk mengisi';

/** Kolom isian K-01d: label di atas, tinggi 56. */
export function Field({
  label,
  required,
  messageAlways,
  value,
  placeholder,
  suffix,
  state = 'normal',
  picker,
  num,
  message,
  onChangeText,
  onBlur,
  onPress,
  inputProps,
}: FieldProps) {
  const { mode, t, fontLimit } = useAppTheme();
  const klasik = mode === 'klasik';
  const locked = state === 'locked';
  const accent = state === 'error' ? colors.error : state === 'active' ? colors.primary : colors.outline;
  const borderWidth = state === 'active' || state === 'error' ? t.border.fieldFocus : t.border.field;
  // Klasik, kolom teks kosong (usul pemilik 04/11/2026, diuji ke user lewat Q-22): sebelum disentuh tertulis
  // "Ketuk untuk mengisi" supaya user awam tahu kolom ini diisi dengan diketuk; begitu diketuk (keyboard muncul)
  // tulisan berganti ke contoh isian, jadi bantuan "isi seperti apa" tetap ada. Modern: contoh isian langsung.
  const [focused, setFocused] = useState(false);
  /*
   * Kolom teks yang disimpan saat selesai diketik (onBlur) harus tetap tersimpan apa pun cara user berhenti mengetik
   * (pemilik 01/12/2026, Log Q-435):
   * - keyboard ditutup dengan tombol Kembali HP: di Android kolom tetap aktif walau keyboard hilang, jadi fokusnya dilepas
   *   saat keyboard tertutup (onBlur ikut berjalan);
   * - halaman ditinggalkan (← Kembali) saat kolom masih aktif: onBlur tidak terpanggil saat kolom dibuang, jadi dipanggil
   *   sendiri. Ketuk di luar kolom ditangani KeypadFormScroll (Keyboard.dismiss).
   */
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Seluruh kolom (label + bingkai + keterangan): yang digulir ke atas keyboard saat diketik (focusArea, Log Q-462)
  const areaRef = useRef<ComponentRef<typeof View>>(null);
  const isFocusedRef = useRef(false);
  const onBlurRef = useRef(onBlur);
  useEffect(() => {
    onBlurRef.current = onBlur;
  });
  useEffect(() => {
    if (!focused) return;
    const subscription = Keyboard.addListener('keyboardDidHide', () => inputRef.current?.blur());
    return () => subscription.remove();
  }, [focused]);
  useEffect(
    () => () => {
      if (isFocusedRef.current) onBlurRef.current?.();
      clearFocusArea(areaRef.current);
    },
    [],
  );
  const shownPlaceholder = klasik && !focused ? TAP_TO_FILL : placeholder;
  // Pratinjau Log Q-250 A: label di garis tepi atas kolom (Modern, form yang menyalakannya)
  const borderLabel = useBorderLabel();
  // Modern: keterangan di bawah kolom hanya saat kolom aktif, error, atau terkunci (pemilik 17/11/2026, Log Q-257 b), supaya
  // halaman lebih ringkas; Klasik selalu tampil (user awam)
  const showMessage = klasik || state !== 'normal' || focused || !!messageAlways;
  // Pembanding UAT kolom cekung (Klasik, Log Q-284); null = rata (versi sekarang)
  const surface = useFieldSurface(locked);

  const valueStyle = [
    styles.value,
    {
      fontFamily: fonts.body,
      fontSize: t.text.body,
      color: locked ? colors.onSurfaceVariant : colors.onSurface,
    },
    num && numeric,
  ];

  return (
    <View ref={areaRef} collapsable={false} style={{ gap: t.space.xs }}>
      {!borderLabel && <FieldLabelText label={label} required={required} />}

      {(() => {
        const box = (
          <Pressable
            disabled={locked || !onPress}
            onPressIn={locked || !onPress ? undefined : () => pressFeedback(mode)}
            onPress={onPress}
            // Kolom yang bisa ditekan (pilihan, keypad) dibacakan sebagai tombol beserta isinya
            accessibilityRole={onPress && !locked ? 'button' : undefined}
            accessibilityLabel={value ? `${label}: ${value}` : label}
            accessibilityHint={picker ? 'Buka daftar pilihan' : undefined}
            style={[
              styles.box,
              {
                paddingHorizontal: t.space.md - (borderWidth - t.border.field),
                // Isi yang turun 2 baris (huruf besar di layar kecil) tidak menempel ke garis kotak; Modern lebih lega di atas
                // karena labelnya menumpang di garis atas. Isi 1 baris tetap di tengah kotak setinggi minimum, tidak berubah
                // (uji 05/12/2026: "Harga paket + sisanya eceran" Pengaturan Toko Modern 360×640 huruf 1,3, Log Q-494)
                paddingTop: borderLabel ? t.space.md : t.space.sm,
                paddingBottom: t.space.sm,
                borderRadius: t.radius.field,
                borderWidth: locked ? 0 : borderWidth,
                borderColor: accent,
                backgroundColor: locked ? colors.surfaceContainer : colors.surfaceContainerLowest,
              },
              surface,
            ]}
          >
            {onChangeText && !locked ? (
              <TextInput
                ref={inputRef}
                value={value}
                onChangeText={onChangeText}
                // Mengetuk kolom teks = membuka keyboard: bergetar (Log Q-290); bukan onFocus, yang juga terpicu tanpa sentuhan
                onPressIn={() => pressFeedback(mode)}
                onFocus={() => {
                  isFocusedRef.current = true;
                  setFocusArea(areaRef.current);
                  setFocused(true);
                }}
                onBlur={() => {
                  isFocusedRef.current = false;
                  clearFocusArea(areaRef.current);
                  setFocused(false);
                  onBlur?.();
                }}
                placeholder={shownPlaceholder}
                placeholderTextColor={colors.onSurfaceVariant}
                maxFontSizeMultiplier={fontLimit.text}
                accessibilityLabel={label}
                style={[valueStyle, noFocusRing]}
                {...inputProps}
              />
            ) : (
              // Isi kolom pilihan tidak dipotong, turun baris bila panjang (Log Q-80 a)
              <AppText style={[valueStyle, !value && { color: colors.onSurfaceVariant }]}>{value || placeholder}</AppText>
            )}
            {suffix ? <AppText color="onSurfaceVariant">{suffix}</AppText> : null}
            {picker && <Icon name="chevron-down" size={24} color={colors.onSurfaceVariant} />}
            {state === 'error' && <Icon name="alert-circle" size={22} color={colors.error} />}
            {locked && <Icon name="lock-outline" size={22} color={colors.onSurfaceVariant} />}
          </Pressable>
        );
        return borderLabel ? (
          <BorderLabeled label={label} required={required} active={state === 'active'} error={state === 'error'} locked={locked}>
            {box}
          </BorderLabeled>
        ) : (
          box
        );
      })()}

      {message && showMessage ? (
        <View style={[styles.message, { gap: t.space.xs }]}>
          {/* Ikon di tengah baris pertama keterangan (Log Q-341) */}
          <LineIcon name={state === 'error' ? 'alert-circle-outline' : 'information-outline'} color={state === 'error' ? colors.error : colors.onSurfaceVariant} />
          <AppText
            variant="caption"
            color={state === 'error' ? 'error' : 'onSurfaceVariant'}
            style={[styles.flex, state === 'error' && { fontFamily: fonts.bodySemiBold }]}
          >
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
  },
  value: { flex: 1, minWidth: 0, paddingVertical: 0 },
  message: { flexDirection: 'row', alignItems: 'flex-start' },
  flex: { flex: 1 },
});
