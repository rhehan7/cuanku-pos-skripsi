import { View } from 'react-native';

import type { ShareTarget, ShareTargetId } from '@/domain/berbagi';
import { useAppTheme } from '@/theme/ThemeContext';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import type { IconName } from './Icon';
import { BottomSheet } from './Sheet';

/** Ikon tiap tujuan. Telegram tidak punya ikon merek di set ikon: pesawat kertas (bentuk logonya). */
const TARGET_ICON: Record<ShareTargetId, IconName> = {
  'whatsapp-business': 'whatsapp',
  whatsapp: 'whatsapp',
  telegram: 'send-outline',
  drive: 'google-drive',
  'drive-akun': 'google-drive',
  folder: 'folder-outline',
};

/**
 * Lembar "Simpan ke" (pemilik 21/11/2026, Log Q-344 (3)): hanya aplikasi pilihan yang terpasang (WhatsApp Business,
 * WhatsApp, Telegram, Google Drive) + folder HP, bukan seluruh menu Bagikan Android. Tombol berlabel di kedua mode (nama
 * aplikasi tidak bisa ditebak dari ikon oleh user awam). `busy` = sedang membuka tujuan (tombol tidak bisa ditekan dua kali).
 */
export function ShareTargetSheet({
  title,
  note,
  targets,
  busy,
  onChoose,
  onClose,
}: {
  title: string;
  /** Keterangan di atas pilihan, mis. kenapa chat pelanggan tidak dibuka langsung (Log Q-386). */
  note?: string;
  targets: readonly ShareTarget[];
  busy: boolean;
  onChoose: (target: ShareTarget) => void;
  onClose: () => void;
}) {
  const { t } = useAppTheme();
  return (
    <BottomSheet visible title={title} onClose={onClose}>
      <View style={{ gap: t.space.md }}>
        {note && <AppText>{note}</AppText>}
        {targets.map((target) => (
          <AppButton
            key={target.id}
            label={target.label}
            icon={TARGET_ICON[target.id]}
            variant="secondary"
            // Pilihan abu-abu (mis. Google Drive tanpa aplikasinya, Log Q-403) tetap bisa ditekan untuk membaca alasannya
            disabled={busy || !!target.disabledReason}
            disabledReason={target.disabledReason ?? 'Sedang membuka tujuan…'}
            onPress={() => onChoose(target)}
          />
        ))}
      </View>
    </BottomSheet>
  );
}
