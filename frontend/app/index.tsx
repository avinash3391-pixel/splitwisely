import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert, ScrollView
} from 'react-native';
import { useRouter, useRootNavigationState } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { postLoginRoute } from '../src/utils/invites';
import { Colors, Spacing, BorderRadius } from '../src/utils/colors';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { user, login, loading: authLoading } = useAuth();
  const router = useRouter();
  const navigationState = useRootNavigationState();
  const callbackProcessed = useRef(false);
  const hasNavigated = useRef(false);

  useEffect(() => {
    // Wait for navigation to be ready
    if (!navigationState?.key) return;
    
    // Only redirect if user exists and we haven't already navigated
    if (user && !hasNavigated.current) {
      hasNavigated.current = true;
      // Use setTimeout to avoid navigation during render
      setTimeout(async () => {
        router.replace(await postLoginRoute() as any);
      }, 0);
    }
    // Reset flag when user logs out
    if (!user) {
      hasNavigated.current = false;
    }
  }, [user, navigationState?.key]);

  const processSessionId = async (sessionId: string) => {
    if (callbackProcessed.current) return;
    callbackProcessed.current = true;
    setLoading(true);
    try {
      const data = await api.post('/api/auth/google-session', { session_id: sessionId });
      await login(data.token, { user_id: data.user_id, email: data.email, name: data.name });
      router.replace(await postLoginRoute() as any);
    } catch (e: any) {
      callbackProcessed.current = false;
      Alert.alert('Error', 'Google sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const extractSessionId = (url: string): string | null => {
    if (!url) return null;
    console.log('Extracting session_id from URL:', url);
    
    // Check hash fragment: ...#session_id=xxx or ...#/session_id=xxx
    const hashMatch = url.match(/[#&?]session_id=([^&]+)/);
    if (hashMatch) {
      console.log('Found session_id in hash:', hashMatch[1]);
      return decodeURIComponent(hashMatch[1]);
    }
    
    // Check query params: ...?session_id=xxx
    try {
      const urlObj = new URL(url);
      const sid = urlObj.searchParams.get('session_id');
      if (sid) {
        console.log('Found session_id in query params:', sid);
        return decodeURIComponent(sid);
      }
      // Also check hash as URLSearchParams
      if (urlObj.hash) {
        const hashString = urlObj.hash.substring(1);
        // Handle both #session_id=xxx and #/path?session_id=xxx
        const hashParams = new URLSearchParams(hashString.replace(/^\/?\??/, ''));
        const hsid = hashParams.get('session_id');
        if (hsid) {
          console.log('Found session_id in hash params:', hsid);
          return decodeURIComponent(hsid);
        }
        // Also try parsing as direct key=value
        const directMatch = hashString.match(/session_id=([^&]+)/);
        if (directMatch) {
          console.log('Found session_id direct in hash:', directMatch[1]);
          return decodeURIComponent(directMatch[1]);
        }
      }
    } catch (e) {
      console.log('URL parsing error:', e);
    }
    
    // Last resort: try raw regex on the full URL
    const rawMatch = url.match(/session_id=([^&\s#]+)/);
    if (rawMatch) {
      console.log('Found session_id via raw regex:', rawMatch[1]);
      return decodeURIComponent(rawMatch[1]);
    }
    
    console.log('No session_id found in URL');
    return null;
  };

  useEffect(() => {
    const checkOAuthCallback = async () => {
      // Web: Check current URL for session_id
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const fullUrl = window.location.href;
        const sessionId = extractSessionId(fullUrl);
        if (sessionId) {
          // Clean up URL
          window.history.replaceState(null, '', window.location.pathname);
          await processSessionId(sessionId);
          return;
        }
      }

      // Native: Check initial URL via Linking
      try {
        const initialUrl = await Linking.getInitialURL();
        console.log('Initial URL on mount:', initialUrl);
        if (initialUrl) {
          const sessionId = extractSessionId(initialUrl);
          if (sessionId) {
            console.log('Processing session from initial URL');
            await processSessionId(sessionId);
          }
        }
      } catch (e) {
        console.log('Error getting initial URL:', e);
      }
    };

    checkOAuthCallback();

    // Listen for URL changes (native deep link callback)
    const subscription = Linking.addEventListener('url', (event) => {
      console.log('URL event received:', event.url);
      const sessionId = extractSessionId(event.url);
      if (sessionId) {
        console.log('Processing session from URL event');
        processSessionId(sessionId);
      }
    });

    return () => subscription.remove();
  }, []);

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/login', { email, password });
      await login(data.token, { user_id: data.user_id, email: data.email, name: data.name });
      router.replace(await postLoginRoute() as any);
    } catch (e: any) {
      Alert.alert('Sign in failed', e.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      // Use only origin for redirect URL (no pathname)
      const redirectUrl = window.location.origin;
      window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
    } else {
      setLoading(true);
      try {
        // Use Linking.createURL for mobile redirect
        const redirectUrl = Linking.createURL('/');
        console.log('OAuth redirect URL:', redirectUrl);
        
        const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
        console.log('Opening auth URL:', authUrl);
        
        const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
        console.log('WebBrowser result:', JSON.stringify(result));
        
        if (result.type === 'success' && result.url) {
          console.log('Success URL:', result.url);
          const sessionId = extractSessionId(result.url);
          console.log('Extracted session_id:', sessionId);
          if (sessionId) {
            await processSessionId(sessionId);
          } else {
            Alert.alert('Error', 'Could not extract session from Google sign-in response.');
          }
        } else if (result.type === 'cancel') {
          console.log('User cancelled Google sign-in');
          // User cancelled - don't show error
        } else if (result.type === 'dismiss') {
          console.log('Browser was dismissed');
          // Check if we got a session via deep link already
          if (!callbackProcessed.current) {
            // Give a moment for deep link to fire
            await new Promise(resolve => setTimeout(resolve, 1000));
            if (!callbackProcessed.current) {
              Alert.alert('Info', 'Sign-in was interrupted. Please try again.');
            }
          }
        }
      } catch (e: any) {
        console.error('Google OAuth error:', e);
        Alert.alert('Error', 'Google sign-in failed. Please try again.');
      } finally {
        setLoading(false);
      }
    }
  };

  if (authLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.logoContainer}>
              <Text style={styles.logoText}>S</Text>
            </View>
            <Text style={styles.title}>Splitwisely</Text>
            <Text style={styles.subtitle}>Split expenses with ease</Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputContainer}>
              <Feather name="mail" size={20} color={Colors.secondary} style={styles.inputIcon} />
              <TextInput
                testID="login-email-input"
                style={styles.input}
                placeholder="Email address"
                placeholderTextColor={Colors.secondary}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.inputContainer}>
              <Feather name="lock" size={20} color={Colors.secondary} style={styles.inputIcon} />
              <TextInput
                testID="login-password-input"
                style={styles.input}
                placeholder="Password"
                placeholderTextColor={Colors.secondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
              />
              <TouchableOpacity
                testID="toggle-password-btn"
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeBtn}
              >
                <Feather name={showPassword ? 'eye-off' : 'eye'} size={20} color={Colors.secondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              testID="login-submit-button"
              style={styles.primaryBtn}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.7}
            >
              {loading ? (
                <ActivityIndicator color={Colors.textInverse} />
              ) : (
                <Text style={styles.primaryBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button" onPress={()=>router.push('/reset-password' as any)}><Text style={{color:Colors.primaryDark,fontWeight:'600',textAlign:'center'}}>Forgot password?</Text></TouchableOpacity>
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.dividerLine} />
            </View>

            <TouchableOpacity
              testID="google-login-button"
              style={styles.googleBtn}
              onPress={handleGoogleLogin}
              disabled={loading}
              activeOpacity={0.7}
            >
              <Feather name="globe" size={20} color={Colors.primary} />
              <Text style={styles.googleBtnText}>Continue with Google</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="phone-login-button"
              style={styles.phoneBtn}
              onPress={() => router.push('/phone-login')}
              disabled={loading}
              activeOpacity={0.7}
            >
              <Feather name="smartphone" size={20} color={Colors.primary} />
              <Text style={styles.phoneBtnText}>Continue with Phone</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            testID="go-to-signup-btn"
            style={styles.switchAuth}
            onPress={() => router.push('/signup')}
          >
            <Text style={styles.switchText}>
              Don't have an account? <Text style={styles.switchTextBold}>Sign Up</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  scrollContent: { flexGrow: 1, paddingHorizontal: Spacing.lg, justifyContent: 'center' },
  header: { alignItems: 'center', marginBottom: Spacing.xxl },
  logoContainer: {
    width: 88, height: 88, borderRadius: 22,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
    marginBottom: Spacing.md,
    shadowColor: Colors.primary, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 16, elevation: 8,
  },
  logoText: { fontSize: 44, fontWeight: '800', color: Colors.textInverse },
  title: { fontSize: 36, fontWeight: '800', color: Colors.primary, letterSpacing: -1.5 },
  subtitle: { fontSize: 16, color: Colors.textSecondary, marginTop: Spacing.xs },
  form: { gap: Spacing.md },
  inputContainer: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, minHeight: 56,
    paddingHorizontal: Spacing.md,
  },
  inputIcon: { marginRight: Spacing.sm },
  input: { flex: 1, fontSize: 16, color: Colors.textPrimary, paddingVertical: Spacing.md },
  eyeBtn: { padding: Spacing.sm },
  primaryBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.pill,
    minHeight: 56, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.sm,
    shadowColor: Colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4,
  },
  primaryBtnText: { color: Colors.textInverse, fontSize: 17, fontWeight: '600' },
  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.sm },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  dividerText: { paddingHorizontal: Spacing.md, color: Colors.textSecondary, fontSize: 14 },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.pill,
    minHeight: 56, borderWidth: 1, borderColor: Colors.border, gap: Spacing.sm,
  },
  googleBtnText: { fontSize: 17, fontWeight: '600', color: Colors.textPrimary },
  phoneBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.pill,
    minHeight: 56, borderWidth: 1, borderColor: Colors.border, gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  phoneBtnText: { fontSize: 17, fontWeight: '600', color: Colors.textPrimary },
  switchAuth: { alignItems: 'center', marginTop: Spacing.xl, paddingBottom: Spacing.xl },
  switchText: { fontSize: 15, color: Colors.textSecondary },
  switchTextBold: { fontWeight: '700', color: Colors.textPrimary },
});
