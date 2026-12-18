import { ConfirmDialog } from './ConfirmDialog';
import { Field } from './Field';

interface CategoryNameDialogProps {
  visible: boolean;
  /** "Tambah kategori baru" / "Ubah nama kategori". */
  title: string;
  confirmLabel: string;
  value: string;
  error: string | null;
  /** Keterangan di bawah kolom bila tidak ada error, mis. berapa produk ikut berganti nama kategorinya. */
  message?: string;
  onChange: (name: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Dialog kolom Nama kategori: Tambah kategori baru (P-04/P-06, P-12) dan Ubah nama kategori (P-12). */
export function CategoryNameDialog({ visible, title, confirmLabel, value, error, message, onChange, onCancel, onConfirm }: CategoryNameDialogProps) {
  return (
    <ConfirmDialog visible={visible} title={title} confirmLabel={confirmLabel} onCancel={onCancel} onConfirm={onConfirm}>
      <Field
        label="Nama kategori"
        required
        value={value}
        onChangeText={onChange}
        placeholder="Contoh: Bumbu Dapur"
        state={error ? 'error' : 'normal'}
        message={error ?? message}
        inputProps={{ autoCapitalize: 'words', autoFocus: true, returnKeyType: 'done', onSubmitEditing: onConfirm }}
      />
    </ConfirmDialog>
  );
}
