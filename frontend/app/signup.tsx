import {Alert} from '../src/utils/dialog';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { postLoginRoute } from '../src/utils/invites';
import { Spacing, BorderRadius } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function SignupScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const { login } = useAuth();
  const router = useRouter();

  const handleSignup = async () => {
    if (loading) return;
    if (challenge && !/^\d{6}$/.test(code)) { Alert.alert('Enter the six-digit verification code'); return; }
    if (!challenge && (!name.trim() || !email.trim() || password.length < 8)) { Alert.alert('Check your details', 'Enter your name, email and a password of at least 8 characters.'); return; }
    setLoading(true);
    try {
      const data = challenge ? await api.post('/api/auth/signup/verify',{challenge_id:challenge,code}) : await api.post('/api/auth/signup',{name:name.trim(),email:email.trim(),password});
      if (data.verification_required) {setChallenge(data.challenge_id);setCode('');return;}
      await login(data.token,{user_id:data.user_id,email:data.email,name:data.name});
      router.replace(await postLoginRoute() as any);
    } catch(e:any) {Alert.alert('Signup failed',e.message || 'Please try again.');}
    finally {setLoading(false);}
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
            onPress={() => router.replace('/')}
            style={styles.backBtn}
          >
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>

          <View style={styles.header}>
            <Text style={styles.title}>{challenge ? 'Verify email' : 'Create Account'}</Text>
            <Text style={styles.subtitle}>{challenge ? 'Enter the code sent to ' + email : 'Join Splitwisely to split expenses'}</Text>
          </View>

          <View style={styles.form}>
            {!challenge ? <>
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
                placeholder="Password (min 8 characters)"
                placeholderTextColor={Colors.secondary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />
            </View>

            </> : <>
              <TextInput accessibilityLabel="Verification code" value={code} onChangeText={v=>setCode(v.replace(/\D/g,'').slice(0,6))} keyboardType="number-pad" maxLength={6} style={[styles.inputContainer,{fontSize:20,color:Colors.textPrimary}]} placeholder="Six-digit code"/>
              <TouchableOpacity onPress={()=>{setChallenge('');setCode('');}}><Text style={{color:Colors.primaryDark,fontWeight:'600'}}>Change email or request another code</Text></TouchableOpacity>
            </>}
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
                <Text style={styles.primaryBtnText}>{challenge ? 'Verify & create account' : 'Create Account'}</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            testID="go-to-login-btn"
            style={styles.switchAuth}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.switchText}>
              Already have an account? <Text style={styles.switchTextBold}>Sign In</Text>
            </Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="link" onPress={()=>router.push('/privacy')} style={{paddingVertical:12}}>
            <Text style={{color:Colors.primaryDark,textAlign:'center',fontWeight:'600'}}>Privacy & account deletion</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  header: { marginTop: Spacing.xl, marginBottom: 24 },
  title: { fontSize: 30, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1.5 },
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
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 56, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.sm,
  },
  primaryBtnText: { color: Colors.textInverse, fontSize: 17, fontWeight: '600' },
  switchAuth: { alignItems: 'center', marginTop: Spacing.xl, paddingBottom: Spacing.xl },
  switchText: { fontSize: 15, color: Colors.textSecondary },
  switchTextBold: { fontWeight: '700', color: Colors.textPrimary },
});
