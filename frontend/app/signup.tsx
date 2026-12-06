import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert, ScrollView
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { postLoginRoute } from '../src/utils/invites';
import { Colors, Spacing, BorderRadius } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function SignupScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  const handleSignup = async () => {
    if (!name || !email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }
    if (password.length < 8) {
      Alert.alert('Error', 'Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/signup', { name, email, password });
      await login(data.token, { user_id: data.user_id, email: data.email, name: data.name });
      router.replace(await postLoginRoute() as any);
    } catch (e: any) {
      // Parse actual error message from backend
      let errorMessage = 'Signup failed. Please try again.';
      try {
        const errorText = e.message || '';
        if (errorText.includes('already registered')) {
          errorMessage = 'This email is already registered. Please sign in instead.';
        } else if (errorText.includes('400') || errorText.includes('Email')) {
          errorMessage = 'This email is already registered. Please sign in instead.';
        } else if (errorText) {
          errorMessage = errorText;
        }
      } catch {}
      Alert.alert('Signup Failed', errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <TouchableOpacity
            testID="back-to-login-btn"
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>

          <View style={styles.header}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>Join Splitwisely to split expenses</Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputContainer}>
              <Feather name="user" size={20} color={Colors.secondary} style={styles.inputIcon} />
              <TextInput
                testID="signup-name-input"
                style={styles.input}
                placeholder="Full name"
                placeholderTextColor={Colors.secondary}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
              />
            </View>

            <View style={styles.inputContainer}>
              <Feather name="mail" size={20} color={Colors.secondary} style={styles.inputIcon} />
              <TextInput
                testID="signup-email-input"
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
                testID="signup-password-input"
                style={styles.input}
                placeholder="Password (min 6 characters)"
                placeholderTextColor={Colors.secondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />
            </View>

            <TouchableOpacity
              testID="signup-submit-button"
              style={styles.primaryBtn}
              onPress={handleSignup}
              disabled={loading}
              activeOpacity={0.7}
            >
              {loading ? (
                <ActivityIndicator color={Colors.textInverse} />
              ) : (
                <Text style={styles.primaryBtnText}>Create Account</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            testID="go-to-login-btn"
            style={styles.switchAuth}
            onPress={() => router.back()}
          >
            <Text style={styles.switchText}>
              Already have an account? <Text style={styles.switchTextBold}>Sign In</Text>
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
  scrollContent: { flexGrow: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  header: { marginTop: Spacing.xl, marginBottom: Spacing.xxl },
  title: { fontSize: 36, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1.5 },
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
  primaryBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.pill,
    minHeight: 56, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.sm,
  },
  primaryBtnText: { color: Colors.textInverse, fontSize: 17, fontWeight: '600' },
  switchAuth: { alignItems: 'center', marginTop: Spacing.xl, paddingBottom: Spacing.xl },
  switchText: { fontSize: 15, color: Colors.textSecondary },
  switchTextBold: { fontWeight: '700', color: Colors.textPrimary },
});
