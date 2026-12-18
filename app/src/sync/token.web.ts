/** Versi web (pratinjau di browser saja) dari token.ts: expo-secure-store tidak ada di web, jadi memakai prefs. */
import { getPref, removePref, setPref } from '@/db/prefs';

const KEY = 'cms.token';

export const getToken = async () => getPref(KEY);
export const setToken = async (token: string) => setPref(KEY, token);
export const removeToken = async () => removePref(KEY);
