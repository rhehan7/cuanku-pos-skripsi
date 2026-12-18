import { useDeferredValue, useState } from 'react';
import { View, type TextStyle } from 'react-native';

import { useAppTheme } from '@/theme/ThemeContext';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { ChoiceList } from './ChoiceList';
import { Field } from './Field';
import { useCloseKeypad } from './keypadClose';
import { Notice } from './Notice';
import type { IconName } from './Icon';
import { SearchField } from './SearchField';
import { BottomSheet } from './Sheet';
import type { BadgeKind } from './StatusBadge';

interface PickerFieldProps<T extends string> {
  label: string;
  required?: boolean;
  placeholder: string;
  /** Judul bottom sheet, mis. "Pilih kategori". */
  sheetTitle: string;
  /** `disabled`: alasan pilihan belum bisa dipilih; ditekan → alasannya tampil di dalam sheet. */
  /** `labelStyle`/`descriptionStyle`: mis. pilihan Ukuran huruf ditulis dalam ukurannya sendiri di dalam sheet. */
  options: { value: T; label: string; description?: string; disabled?: string; badge?: BadgeKind; labelStyle?: TextStyle; descriptionStyle?: TextStyle }[];
  value: T | null;
  onChange: (value: T) => void;
  /** Pesan saat pilihan terkunci ditekan; bawaan "<nama> belum bisa dipilih. <alasan>". */
  disabledText?: (label: string, reason: string) => string;
  /**
   * Tombol di bawah daftar yang selalu terlihat, mis. [Tambah kategori baru] dan [Ubah daftar kategori] (Fitur 1 §1.4).
   * Bertumpuk selebar sheet (label panjang tidak terpotong di layar sempit). Menekan tombol menutup sheet dulu.
   */
  footerActions?: { label: string; icon: IconName; onPress: (query: string) => void; primary?: boolean }[];
  /**
   * Kolom cari di atas daftar (teks bebas, keyboard bawaan). `filter` menyaring pilihan; `show` menentukan kapan kolom
   * tampil (mis. hanya bila pilihannya banyak). Ketikan dibersihkan saat sheet ditutup; tombol bawah menerima ketikannya.
   */
  search?: {
    placeholder: string;
    show: (total: number, query: string) => boolean;
    filter: (options: { value: T; label: string }[], query: string) => { value: T; label: string }[];
    /** Pesan bila tidak ada pilihan yang tampil; `query` kosong = memang belum ada pilihan. */
    empty: (query: string) => string;
    /** Keterangan di bawah kolom cari (mis. cara memilih, jumlah hasil); kosong atau tidak ada hasil → tidak tampil. */
    hint?: (shown: number, total: number, query: string) => string;
  };
  /** Pesan error di bawah kolom (mis. wajib dipilih). */
  error?: string;
  /** Keterangan di bawah kolom, mis. arti pilihan yang sedang dipakai (Pengaturan Toko ringkas, Log Q-307). */
  message?: string;
}

/**
 * Kolom pilihan (K-01d, ▼) yang membuka bottom sheet K-05c berisi daftar pilihan (K-03c). Memilih langsung
 * menutup sheet dan mengisi kolom.
 */
export function PickerField<T extends string>({ label, required, placeholder, sheetTitle, options, value, onChange, disabledText, footerActions, search, error, message }: PickerFieldProps<T>) {
  const { t } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const closeKeypad = useCloseKeypad();
  // Pilihan nonaktif yang terakhir ditekan: alasannya ditampilkan di bagian bawah sheet yang tidak ikut digulir (toast
  // tertutup sheet di HP; di bawah daftar pun tidak terlihat bila daftarnya panjang, temuan pemilik 14/11/2026)
  const [why, setWhy] = useState<string | null>(null);
  const selected = options.find((option) => option.value === value);
  const close = () => {
    setOpen(false);
    setQuery('');
    setWhy(null);
  };
  // Hasil saring dipetakan kembali ke pilihan aslinya supaya keterangan, badge, dan alasan terkunci ikut terbawa
  // Ketikan langsung tampil; pilihan disaring sesudahnya (useDeferredValue, sama dengan kolom cari lain, Log Q-439)
  const searchQuery = useDeferredValue(query);
  const byValue = new Map(options.map((option) => [option.value, option]));
  const shown = search && searchQuery.trim() ? search.filter(options, searchQuery).map((option) => byValue.get(option.value) ?? option) : options;
  const hint = search?.hint && shown.length > 0 ? search.hint(shown.length, options.length, searchQuery.trim()) : '';

  return (
    <>
      <Field
        label={label}
        required={required}
        placeholder={placeholder}
        value={selected?.label}
        picker
        state={error ? 'error' : 'normal'}
        message={error ?? message}
        onPress={() => {
          // Membuka daftar pilihan menutup keypad yang masih terbuka (keypadClose.ts)
          closeKeypad();
          setOpen(true);
        }}
      />
      <BottomSheet
        visible={open}
        title={sheetTitle}
        onClose={close}
        top={
          search?.show(options.length, query) ? (
            <View style={{ gap: t.space.sm }}>
              <SearchField value={query} onChangeText={setQuery} placeholder={search.placeholder} accessibilityLabel={search.placeholder} />
              {hint ? (
                <AppText variant="caption" accessibilityLiveRegion="polite">
                  {hint}
                </AppText>
              ) : null}
            </View>
          ) : undefined
        }
        footer={
          why || footerActions?.length ? (
            <View style={{ gap: t.space.sm }}>
              {why ? <Notice tone="info" title={why} /> : null}
              {footerActions?.map((a) => (
                <AppButton
                  key={a.label}
                  label={a.label}
                  // `primary`: aksi bawah yang paling sering dipakai (mis. [Tambah kategori baru], Log Q-123)
                  variant={a.primary ? 'primary' : 'secondary'}
                  // Ikon hanya tampil di Modern; label berupa kata kerja, bukan simbol "+" (user awam)
                  icon={a.icon}
                  onPress={() => {
                    const trimmedQuery = query.trim();
                    close();
                    a.onPress(trimmedQuery);
                  }}
                />
              ))}
            </View>
          ) : undefined
        }
      >
        {shown.length === 0 && search ? (
          <AppText color="onSurfaceVariant" accessibilityLiveRegion="polite">
            {search.empty(searchQuery.trim())}
          </AppText>
        ) : (
          <ChoiceList<T>
            accessibilityLabel={sheetTitle}
            options={shown}
            value={value ?? ('' as T)}
            onChange={(picked) => {
              onChange(picked);
              close();
            }}
            onDisabledPress={(disabledValue, reason) => {
              const name = options.find((option) => option.value === disabledValue)?.label ?? '';
              setWhy(disabledText ? disabledText(name, reason) : `${name} belum bisa dipilih. ${reason}`);
            }}
          />
        )}
      </BottomSheet>
    </>
  );
}
