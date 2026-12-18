import { useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { convertEntry, equivalentText, type JumlahEntry, type JumlahUnit } from '@/domain/jumlah';
import { unitChangeMessage } from '@/domain/jumlah-pesan';
import { useAppTheme } from '@/theme/ThemeContext';
import { colors, fonts, numeric, size } from '@/theme/tokens';
import { AppText } from './AppText';
import { BorderLabeled, FieldLabelText, useBorderLabel } from './FieldLabel';
import { LineIcon } from './LineIcon';
import { HintBubble } from './HintBubble';
import { usePageHint } from './PageHints';
import { hintDuration } from './KeypadPanel';
import { KeypadTipContext } from './KeypadTip';
import { UnitSegment } from './UnitSegment';
import { useHintFrequency, useOnceHint } from './useOnceHint';
import { pressFeedback } from './feedback';
import { useFieldClear } from './FieldClear';
import { useFieldSurface } from './fieldSurface';

/**
 * Kunci petunjuk "Ketuk gram…" (C.2) mode Modern: satu kali untuk seluruh aplikasi di HP ini.
 * K-03 v6: kunci lama 'satuan-berat' ikut terisi saat petunjuk ditutup di mode Klasik, jadi diganti.
 */
export const UNIT_HINT_KEY = 'satuan-berat-modern';

/** Lebar minimum kolom angka (angka + satuan) sebelum tombol satuan dipindah ke bawah. */
const MIN_BOX = 150;

interface JumlahFieldProps {
  label: string;
  required?: boolean;
  entry: JumlahEntry;
  unit: JumlahUnit;
  /** Ada → tampil pilihan [kg | gram] di samping kolom (produk berat, C.2). */
  onUnitChange?: (unit: 'kg' | 'gram') => void;
  /** Kolom sedang diisi: garis tepi primary (C.1). */
  active?: boolean;
  onPress?: () => void;
  /** Keterangan di bawah kolom, atau pesan error bila `error` (garis dan tulisan merah, seperti K-01d). */
  message?: string;
  error?: boolean;
  /** Keterangan tetap tampil di Modern walau kolom belum ditekan (sama dengan RupiahField/Field, Log Q-347). */
  messageAlways?: boolean;
  /** Mengosongkan isi lewat ✕ di kolom (hanya pembanding UAT, Log Q-286 D). */
  onClear?: () => void;
}

/**
 * Kolom jumlah (K-01d + C.1): bukan keyboard bawaan; menekan kolom membuka Keypad Jumlah.
 * Isi kosong tampil "0" redup (nilai default 0). Angka lama yang tersorot (mode ubah) diberi latar.
 */
export function JumlahField({ label, required, entry, unit, onUnitChange, active, onPress, message, error, messageAlways, onClear }: JumlahFieldProps) {
  const { mode, t } = useAppTheme();
  // Pembanding UAT kolom cekung (Klasik, Log Q-284); null = rata
  const surface = useFieldSurface();
  const klasik = mode === 'klasik';
  const borderWidth = active || error ? t.border.fieldFocus : t.border.field;
  const empty = entry.text === '';
  const clear = useFieldClear(onClear, empty, label);
  // "Sama dengan …" dalam satuan lain, supaya user yakin angkanya terbaca benar (usulan Q-10)
  const equivalent = unit === 'pcs' ? null : equivalentText(entry.text, unit);
  const showUnitInfo = klasik && unit !== 'pcs' && !!onUnitChange;
  const unitName = unit === 'kg' ? 'kilogram (kg)' : 'gram';
  // Pratinjau Log Q-250 A: label di garis tepi atas kolom (Modern, form yang menyalakannya)
  const borderLabel = useBorderLabel();
  // Modern: keterangan di bawah kolom hanya saat kolom aktif, error, atau terkunci (pemilik 17/11/2026, Log Q-257 b), supaya
  // halaman lebih ringkas; Klasik selalu tampil (user awam)
  const showMessage = klasik || active || !!error || !!messageAlways;

  // Ganti satuan mengubah angka yang sudah diketik → selalu diberitahukan (K-02 v3, "jangan diam")
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  // Tooltip satuan (K-03, C.2) muncul saat kolom berat dibuka. Frekuensi (K-03 v5, Q-17):
  // - Klasik: sesuai Pengaturan Toko → "Petunjuk penggunaan": setiap kali kolom dibuka (bawaan),
  //   sekali per kunjungan halaman, atau mati
  // - Modern: sekali saja di HP ini
  const onceHint = useOnceHint(UNIT_HINT_KEY);
  const pageHint = usePageHint(UNIT_HINT_KEY);
  const [frequency] = useHintFrequency();
  const [dismissedThisOpen, setDismissedThisOpen] = useState(false);
  const hintSeen = !klasik ? onceHint.seen : frequency === 'mati' ? true : frequency === 'halaman' ? pageHint.seen : dismissedThisOpen;
  // Catatan tiap mode terpisah: menutup petunjuk di Klasik tidak menandai "sudah dilihat" untuk Modern
  // (sebelumnya tooltip Modern tidak pernah muncul setelah HP dipakai di Klasik)
  const unitHint = {
    dismiss: () => {
      if (!klasik) {
        onceHint.dismiss();
        return;
      }
      setDismissedThisOpen(true);
      pageHint.dismiss();
    },
  };
  // Membuka kolom lagi = kesempatan baru untuk petunjuk (mode "setiap kali")
  const openField = () => {
    setDismissedThisOpen(false);
    onPress?.();
  };
  const showUnitHint = !!active && !!onUnitChange && unit !== 'pcs' && !hintSeen;
  // Tooltip menunjuk pilihan LAIN (yang bisa dipilih), dan menyebut satuan yang sedang dipakai (K-03 v3)
  const otherUnit: 'kg' | 'gram' = unit === 'gram' ? 'kg' : 'gram';
  // Posisi panah: diukur dari tepi kanan baris ke tengah tombol satuan yang ditunjuk
  const [rowWidth, setRowWidth] = useState(0);
  const [segmentX, setSegmentX] = useState(0);
  const [segmentWidth, setSegmentWidth] = useState(0);
  // Layar sempit (mis. 320 dp): bila kolom tersisa < MIN_BOX, tombol satuan turun ke bawah kolom
  // supaya angka tidak terpotong
  const stackUnit = rowWidth > 0 && segmentWidth > 0 && rowWidth - segmentWidth - t.space.sm < MIN_BOX;
  const [items, setItems] = useState<Partial<Record<'kg' | 'gram', { x: number; width: number }>>>({});
  const target = items[otherUnit];

  // Letak tooltip (pemilik 04/11/2026):
  // - Form ber-`float` (Isi Jumlah T-03 di semua ukuran; form lain di layar kecil, tinggi < 720 dp) → mengambang di bawah
  //   [kg | gram], digambar form (FloatingTip). Sebelumnya layar kecil memakai panel keypad (Q-19, K-03 v9).
  // - Selain itu → di atas label kolom, panah panjang menunjuk [kg | gram], supaya label dan kolom tetap menyatu.
  const tipSpace = useContext(KeypadTipContext);
  const floatTip = showUnitHint && !!tipSpace?.float;
  const inlineHint = showUnitHint && !floatTip;
  // Tinggi label: panjang panah dari atas label sampai baris kolom
  const [labelHeight, setLabelHeight] = useState(0);
  const segmentRef = useRef<ComponentRef<typeof View>>(null);
  // Fungsi tutup terbaru untuk tombol [Mengerti] di gelembung mengambang (diperbarui setelah render)
  const dismissRef = useRef(unitHint.dismiss);
  useEffect(() => {
    dismissRef.current = unitHint.dismiss;
  });
  const setTip = tipSpace?.setTip;
  const scrollTick = tipSpace?.scrollTick;
  // Tengah tombol yang ditunjuk, dari tepi kiri segmen. [gram] dihitung dari [kg] di sebelah kirinya (kedua tombol menempel):
  // di web posisi [gram] bisa basi saat [kg] melebar (ikon ✓ termuat belakangan), sedangkan lebar selalu terbaru.
  const kgItem = items.kg;
  const targetCenter = !target ? undefined : otherUnit === 'gram' && kgItem ? kgItem.x + kgItem.width + target.width / 2 : target.x + target.width / 2;
  useEffect(() => {
    if (!setTip || !floatTip) return;
    // Posisi tombol satuan diukur dalam koordinat jendela, lalu form meletakkan gelembung tepat di bawahnya. Diukur ulang
    // saat ukuran tombol terbaca dan saat isi halaman digulir (scrollTick), tanpa menghapus gelembung di antara dua
    // pengukuran (supaya tidak berkedip); gelembung dihapus oleh efek berikutnya.
    let alive = true;
    segmentRef.current?.measureInWindow((x, y, _w, height) => {
      if (!alive || targetCenter === undefined) return;
      // Kalimat pendek (pemilik 04/11/2026): satuan yang sedang dipakai sudah tertulis di dalam kolom
      const content = (
        <>
          Ketuk{' '}
          <AppText variant="caption" style={styles.hintStrong}>
            {otherUnit}
          </AppText>{' '}
          kalau ingin mengisi dalam satuan {otherUnit}.
        </>
      );
      setTip({
        onDismiss: () => dismissRef.current(),
        content,
        anchor: { x: x + targetCenter, y: y + height },
      });
    });
    return () => {
      alive = false;
    };
  }, [setTip, floatTip, otherUnit, targetCenter, scrollTick, rowWidth, stackUnit]);
  useEffect(() => {
    if (!setTip || !floatTip) return;
    return () => setTip(null);
  }, [setTip, floatTip]);

  // Tooltip di atas label: ujung panah dihitung dari posisi baris dan tombol satuan di layar (koordinat jendela). Posisi dari
  // onLayout bisa basi di web (onLayout hanya terpanggil saat ukuran berubah, bukan saat bergeser), panah meleset ±10 dp.
  const rowRef = useRef<ComponentRef<typeof View>>(null);
  const [measured, setMeasured] = useState<{
    unit: 'kg' | 'gram';
    right: number;
  } | null>(null);
  useEffect(() => {
    if (!inlineHint || targetCenter === undefined) return;
    let alive = true;
    rowRef.current?.measureInWindow((rowX, _ry, rowWidth) =>
      segmentRef.current?.measureInWindow((segmentX) => {
        if (alive)
          setMeasured({
            unit: otherUnit,
            right: rowX + rowWidth - (segmentX + targetCenter),
          });
      }),
    );
    return () => {
      alive = false;
    };
  }, [inlineHint, otherUnit, targetCenter, rowWidth, segmentWidth, labelHeight]);
  // Hasil ukur hanya dipakai untuk satuan yang sama: setelah ganti satuan, panah langsung memakai hitungan dari ukuran tombol
  // (bukan posisi lama), jadi panah tidak sempat tampil di tombol sebelumnya lalu melompat (pemilik 04/11/2026).
  // Cadangan sebelum ukuran terbaca: [gram] paling kanan (±40 dp dari tepi), [kg] di kirinya.
  const arrowRight =
    measured?.unit === otherUnit
      ? measured.right
      : rowWidth && targetCenter !== undefined
        ? rowWidth - (segmentX + targetCenter)
        : otherUnit === 'gram'
          ? 40
          : 118;

  const changeUnit = (to: 'kg' | 'gram') => {
    // Menekan pilihan satuan berarti user sudah tahu caranya → petunjuk tidak perlu muncul lagi
    if (showUnitHint) unitHint.dismiss();
    if (!onUnitChange || unit === 'pcs' || to === unit) return;
    const after = convertEntry(entry, unit, to).text;
    const text = unitChangeMessage(unit, to, entry.text, after);
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), hintDuration(text));
    onUnitChange(to);
  };

  // Kolomnya sendiri (angka + satuan); judulnya di garis tepi (Modern) atau di atas kolom (Klasik)
  const box = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${empty ? '0' : entry.text} ${unit}`}
      accessibilityHint="Buka keypad untuk mengisi jumlah"
      onPressIn={() => pressFeedback(mode)}
      onPress={openField}
      style={[
        styles.box,
        {
          borderRadius: t.radius.field,
          borderWidth,
          borderColor: active ? colors.primary : error ? colors.error : colors.outline,
          paddingHorizontal: t.space.md - (borderWidth - t.border.field),
        },
        surface,
        clear.pad,
      ]}
    >
      <View style={styles.valueWrap}>
        <AppText
          style={[
            styles.value,
            {
              fontSize: t.text.section + 2,
              color: empty ? colors.onSurfaceVariant : colors.onSurface,
            },
            entry.replace && !empty && styles.selected,
            numeric,
          ]}
          numberOfLines={1}
          capped
        >
          {empty ? '0' : entry.text}
        </AppText>
      </View>
      {/* Satuan selalu tertulis di dalam kolom: "10¼ kg", "600 gram", "13 pcs" */}
      <AppText color="onSurfaceVariant" style={[styles.unit, { fontSize: t.text.body }]}>
        {unit}
      </AppText>
    </Pressable>
  );

  return (
    <View style={{ gap: t.space.xs }}>
      {/* Tooltip di atas label (panah panjang ke [kg | gram]) supaya tidak tertutup keypad dan label tetap menempel di kolomnya */}
      {inlineHint && (
        <View>
          <HintBubble onDismiss={unitHint.dismiss} arrowRight={arrowRight} stem={labelHeight + 2 * t.space.xs}>
            Ketuk{' '}
            <AppText variant="caption" style={styles.hintStrong}>
              {otherUnit}
            </AppText>{' '}
            kalau ingin mengisi dalam satuan {otherUnit}.
          </HintBubble>
        </View>
      )}
      {!borderLabel && <FieldLabelText label={label} required={required} onLayout={(event) => setLabelHeight(event.nativeEvent.layout.height)} />}
      <View
        ref={rowRef}
        collapsable={false}
        style={[styles.line, borderLabel && !stackUnit && styles.lineBottom, stackUnit && styles.stacked, { gap: t.space.sm }]}
        onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
      >
        {borderLabel ? (
          <View style={styles.boxWrap}>
            <BorderLabeled label={label} required={required} active={active} error={error}>
              <View>
                {box}
                {clear.button}
              </View>
            </BorderLabeled>
          </View>
        ) : (
          <View style={styles.boxWrap}>
            {box}
            {/* ✕ di atas sisi kanan kolom (pembanding UAT Q-286 D; tombol tersendiri, bukan di dalam tombol kolom) */}
            {clear.button}
          </View>
        )}
        {onUnitChange && unit !== 'pcs' && (
          <View
            ref={segmentRef}
            collapsable={false}
            style={stackUnit && styles.unitBelow}
            onLayout={(event) => {
              setSegmentX(event.nativeEvent.layout.x);
              setSegmentWidth(event.nativeEvent.layout.width);
            }}
          >
            <UnitSegment
              value={unit}
              onChange={changeUnit}
              fieldLabel={label}
              onItemLayout={(unit, layout) =>
                setItems((prev) => ({
                  ...prev,
                  [unit]: { x: layout.x, width: layout.width },
                }))
              }
            />
          </View>
        )}
      </View>
      {/*
        Satu baris keterangan (Q-12): Klasik "✓ Satuan dipilih: kilogram (kg) · sama dengan 10.250 gram",
        Modern hanya "⇄ Sama dengan 10.250 gram". Satuan ditulis dengan kata-kata untuk user awam (K-02 v3).
      */}
      {/* Selama tooltip tampil baris ini disembunyikan: isinya sama ("Sekarang mengisi dalam satuan kg"),
          dan ruangnya dipakai supaya tooltip + kolom terlihat di atas keypad (K-03 v9) */}
      {!showUnitHint && (showUnitInfo || equivalent) && (
        <View style={[styles.infoLine, { gap: t.space.xs }]}>
          <LineIcon name={showUnitInfo ? 'check-circle' : 'swap-horizontal'} size={18} color={showUnitInfo ? colors.primary : colors.onSurfaceVariant} />
          <AppText variant="caption" color={showUnitInfo ? 'onSurface' : 'onSurfaceVariant'} num style={styles.flex}>
            {showUnitInfo && (
              <>
                Satuan dipilih:{' '}
                <AppText variant="caption" color="onSurface" style={styles.bold}>
                  {unitName}
                </AppText>
              </>
            )}
            {showUnitInfo && equivalent ? ' · sama dengan ' : equivalent ? 'Sama dengan ' : ''}
            {equivalent && (
              <AppText variant="caption" color="onSurface" num style={styles.bold}>
                {equivalent}
              </AppText>
            )}
          </AppText>
        </View>
      )}
      {message && showMessage ? (
        <View style={[styles.infoLine, { gap: t.space.xs }]}>
          {/* Ikon di tengah baris pertama keterangan (Log Q-341) */}
          <LineIcon name={error ? 'alert-circle-outline' : 'information-outline'} color={error ? colors.error : colors.onSurfaceVariant} />
          <AppText variant="caption" color={error ? 'error' : 'onSurfaceVariant'} style={[styles.flex, error && styles.bold]}>
            {message}
          </AppText>
        </View>
      ) : null}
      {notice && (
        <View style={[styles.notice, { gap: t.space.sm }]} accessibilityLiveRegion="polite">
          <LineIcon name="information-outline" color={colors.onSecondaryContainer} />
          <AppText variant="caption" style={[styles.flex, { color: colors.onSecondaryContainer }]}>
            {notice}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center' },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  unitBelow: { alignSelf: 'flex-end' },
  // Pembungkus kolom berlabel di garis tepi (Log Q-250 A): melebar seperti kolomnya
  boxWrap: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  // Label di garis tepi menambah ruang di atas kolom: [kg · gram] disejajarkan ke dasar kolom, bukan ke tengah pembungkus
  lineBottom: { alignItems: 'flex-end' },
  box: {
    flex: 1,
    minWidth: 0,
    minHeight: size.field,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceContainerLowest,
  },
  valueWrap: { flex: 1, minWidth: 0, flexDirection: 'row' },
  unit: { flexShrink: 0 },
  infoLine: { flexDirection: 'row', alignItems: 'flex-start' },
  bold: { fontFamily: fonts.bodyBold },
  hintStrong: { fontFamily: fonts.bodyBold, color: colors.inversePrimary },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.secondaryContainer,
  },
  flex: { flex: 1 },
  value: { fontFamily: fonts.bodyBold },
  selected: {
    backgroundColor: colors.primaryContainer,
    color: colors.onPrimaryContainer,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
});
