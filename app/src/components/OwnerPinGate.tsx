import { useCallback, useState } from 'react';

import { pinNeeded } from '@/db/pin';
import { PinSheet } from './PinSheet';
import type { OwnerPin } from './useOwnerPin';

type Request = { mode: 'cek'; reason: string; run: () => void } | { mode: 'buat' | 'ganti'; onNewPin: (pin: string) => Promise<void> | void };

/**
 * Gerbang PIN pemilik untuk aksi sensitif (Log Q-102, Q-172). Pemakaian di halaman:
 *   const pin = useOwnerPin();   // dari './useOwnerPin' (memilih gerbang ini atau tanpa PIN menurut edisi)
 *   pin.guard('untuk membatalkan transaksi', () => setCancelling(true));
 *   … {pin.element}
 * PIN mati, atau masih diingat (pilihan "Tanya PIN") → aksi langsung jalan. Selain itu lembar PIN tampil dulu; aksi jalan
 * setelah PIN benar, dan tidak jalan bila lembar ditutup. `always` = pengaturan PIN sendiri, selalu ditanya.
 * Lembar digambar di dalam halaman sebagai lapisan di atas seluruh isi (bukan Modal, supaya ikut terlindung dari rekam
 * layar, Log Q-180), jadi `element` harus anak terakhir akar halaman, bukan di dalam daftar yang digulir. Membuat dan
 * mengganti PIN (Pengaturan Toko) juga lewat sini karena alasan yang sama.
 */
export function useOwnerPinGate(): OwnerPin {
  const [request, setRequest] = useState<Request | null>(null);

  const guard = useCallback((reason: string, run: () => void, options?: { always?: boolean }) => {
    if (!pinNeeded(options?.always)) {
      run();
      return;
    }
    setRequest({ mode: 'cek', reason, run });
  }, []);
  const create = useCallback((onNewPin: (pin: string) => Promise<void> | void) => setRequest({ mode: 'buat', onNewPin }), []);
  const change = useCallback((onNewPin: (pin: string) => Promise<void> | void) => setRequest({ mode: 'ganti', onNewPin }), []);

  const element = request ? (
    <PinSheet
      mode={request.mode}
      reason={request.mode === 'cek' ? `PIN diperlukan ${request.reason}.` : undefined}
      onSuccess={async (newPin) => {
        if (request.mode === 'cek') {
          setRequest(null);
          request.run();
          return;
        }
        if (!newPin) return;
        await request.onNewPin(newPin);
        setRequest(null);
      }}
      onClose={() => setRequest(null)}
    />
  ) : null;

  return { guard, create, change, element };
}
