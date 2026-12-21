import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';

const KEY = 'pending_group_invite';
export function parseInvite(value: string): string | null {
  const match = value.trim().match(/(?:^|[/?=&])(?:inv_[a-f0-9]{16}(?:[a-f0-9]{16})?)(?=$|[&#/])/i);
  return match ? match[0].replace(/^[/?=&]/, '').toLowerCase() : null;
}
export async function rememberInvite(code: string) {
  await AsyncStorage.setItem(KEY, code);
}
export async function clearInvite() {
  await AsyncStorage.removeItem(KEY);
}
export async function postLoginRoute(): Promise<string> {
  const code = parseInvite((await AsyncStorage.getItem(KEY)) || '');
  return code ? '/join?code=' + encodeURIComponent(code) : '/(tabs)/groups';
}
export function inviteUrl(code: string): string {
  const base = process.env.EXPO_PUBLIC_APP_URL?.replace(/\/+$/, '');
  if (base && /^https?:\/\//i.test(base)) return base + '/join?code=' + encodeURIComponent(code);
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin + '/join?code=' + encodeURIComponent(code);
  return Linking.createURL('/join', { queryParams: { code } });
}
