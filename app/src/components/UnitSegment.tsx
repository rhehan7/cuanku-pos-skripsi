import { Segmented } from './Segmented';

interface UnitSegmentProps {
  value: 'kg' | 'gram';
  onChange: (unit: 'kg' | 'gram') => void;
  /** Nama kolom, untuk pembaca layar ("Satuan Stok Saat Ini"). */
  fieldLabel: string;
  onItemLayout?: (unit: 'kg' | 'gram', layout: { x: number; width: number }) => void;
}

/**
 * Tombol segmen [● kg | gram] K-03 (spesifikasi C.2): di samping setiap kolom jumlah berat,
 * default kg. Terpilih tebal berlatar warna + centang (Klasik: `primary` solid); yang lain tetap terbaca.
 * Tampilan dasar dari Segmented (K-02c); petunjuk pertama kali ada di HintBubble.
 */
export function UnitSegment({ value, onChange, fieldLabel, onItemLayout }: UnitSegmentProps) {
  return (
    <Segmented
      compact
      fieldHeight
      keepKeypad
      accessibilityLabel={`Satuan ${fieldLabel}`}
      value={value}
      onChange={onChange}
      onItemLayout={onItemLayout}
      options={[
        { value: 'kg', label: 'kg', a11y: 'kilogram' },
        { value: 'gram', label: 'gram', a11y: 'gram' },
      ]}
    />
  );
}
