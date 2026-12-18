/**
 * Pemanggilan API server CMS (cms/src/app/api/v1). Arti setiap jawaban ada di src/domain/sinkron.ts.
 */
import Constants from 'expo-constants';

import { reportId, type ErrorEntry } from '@/domain/laporan-kesalahan';
import { PESAN_TANPA_INTERNET, readActivation, readSettings, type ActivationResult, type SettingsResult } from '@/domain/sinkron';
import { appVersion, deviceModel, installationId } from './perangkat';

const TIMEOUT_MS = 15000;

/**
 * Alamat server CMS. Selama pengembangan: laptop yang sama dengan Metro (Expo Go membuka exp://IP-laptop:8081,
 * CMS di IP yang sama port 3000), jadi HP di WiFi yang sama langsung tersambung. Bisa diganti lewat
 * EXPO_PUBLIC_CMS_URL (mis. alamat hosting nanti, Log Q-24).
 */
export function cmsBaseUrl(): string {
  const env = process.env.EXPO_PUBLIC_CMS_URL;
  if (env) return env.replace(/\/$/, '');
  const host =
    Constants.expoConfig?.hostUri?.split(':')[0] ||
    (globalThis as { location?: { hostname?: string } }).location?.hostname ||
    'localhost';
  return `http://${host}:3000`;
}

type Answer = { status: number; body: Record<string, unknown> | null } | null;

/** fetch dengan batas waktu; null = server tidak bisa dihubungi (tanpa internet, server mati, salah alamat). */
async function call(path: string, init: RequestInit): Promise<Answer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${cmsBaseUrl()}${path}`, { ...init, signal: ctrl.signal });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function activate(kode: string): Promise<ActivationResult> {
  const answer = await call('/api/v1/aktivasi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kode, installationId: installationId(), model: deviceModel() }),
  });
  if (!answer) return { ok: false, error: 'tanpa_internet', message: PESAN_TANPA_INTERNET };
  return readActivation(answer.status, answer.body);
}

/**
 * Ambil pengaturan terbaru. `pin`: status PIN pemilik HP ini (menyala sejak kapan / mati) ikut dilaporkan supaya terlihat
 * di Detail Toko CMS (Log Q-179): PIN yang tiba-tiba dibuat bukan oleh pemilik bisa ketahuan. Hanya status, tidak pernah
 * PIN atau sidiknya.
 */
export async function fetchSettings(token: string, version: number, pin: { enabled: boolean; since: string | null }): Promise<SettingsResult> {
  const query = `versi=${version}&pin=${pin.enabled ? 1 : 0}${pin.enabled && pin.since ? `&pinSejak=${encodeURIComponent(pin.since)}` : ''}`;
  const answer = await call(`/api/v1/pengaturan?${query}`, { headers: { Authorization: `Bearer ${token}` } });
  return answer ? readSettings(answer.status, answer.body) : { kind: 'gagal' };
}

/**
 * Kirim catatan kesalahan ke CMS (Log Q-366). true = diterima server (catatan lalu ditandai terkirim di HP); false =
 * gagal (tanpa internet, server mati, ditolak), dicoba lagi di cek pengaturan berikutnya.
 */
export async function sendErrorReports(token: string, reports: ErrorEntry[]): Promise<boolean> {
  const answer = await call('/api/v1/laporan-kesalahan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    // Setiap catatan dikirim dengan ID-nya; catatan lama (sebelum ada ID) memakai ID dari waktunya, supaya tidak ditolak server
    body: JSON.stringify({ reports: reports.map((entry) => ({ ...entry, id: reportId(entry) })), appVersion: appVersion(), model: deviceModel() }),
  });
  return answer?.status === 200;
}
