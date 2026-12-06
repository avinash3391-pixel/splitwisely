import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
const KEY='auth_token';

// Native tokens stay in Keychain/Keystore. Browser tokens are scoped to the tab.
export async function getSessionToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return null;
    const current = window.sessionStorage.getItem(KEY);
    if (current) return current;
    const legacy = await AsyncStorage.getItem(KEY);
    if (legacy) { window.sessionStorage.setItem(KEY,legacy); await AsyncStorage.removeItem(KEY); }
    return legacy;
  }
  const current = await SecureStore.getItemAsync(KEY);
  if (current) { await AsyncStorage.removeItem(KEY); return current; }
  const legacy = await AsyncStorage.getItem(KEY);
  if (legacy) {
    await SecureStore.setItemAsync(KEY,legacy,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    await AsyncStorage.removeItem(KEY);
  }
  return legacy;
}
export async function setSessionToken(token:string) {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') throw new Error('Browser storage unavailable');
    window.sessionStorage.setItem(KEY,token);
  } else {
    await SecureStore.setItemAsync(KEY,token,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
  }
  await AsyncStorage.removeItem(KEY);
}
export async function clearSessionToken() {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(KEY);
  } else { await SecureStore.deleteItemAsync(KEY); }
  await AsyncStorage.removeItem(KEY);
}
