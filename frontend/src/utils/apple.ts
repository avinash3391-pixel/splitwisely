import * as Apple from 'expo-apple-authentication';
import { Platform } from 'react-native';
import { api } from './api';

export const appleEnabled = Platform.OS === 'ios' && process.env.EXPO_PUBLIC_APPLE_SIGN_IN === 'true';
export async function appleAuthorization() {
  if (!appleEnabled || !(await Apple.isAvailableAsync())) throw new Error('Open the iOS app to authorize with Apple.');
  const {nonce} = await api.post('/api/auth/apple/start', {});
  const credential = await Apple.signInAsync({nonce, requestedScopes: [
    Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL,
  ]});
  if (!credential.authorizationCode) throw new Error('Apple did not return an authorization code.');
  return {nonce, authorization_code: credential.authorizationCode,
    name: [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ')};
}
