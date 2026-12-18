/** Token perangkat dari server CMS, disimpan terenkripsi di HP (expo-secure-store; spesifikasi CMS [USULAN DEV]). */
import * as SecureStore from 'expo-secure-store';

const KEY = 'cms.token';

export const getToken = () => SecureStore.getItemAsync(KEY);
export const setToken = (token: string) => SecureStore.setItemAsync(KEY, token);
export const removeToken = () => SecureStore.deleteItemAsync(KEY);
