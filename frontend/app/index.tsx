import * as Apple from 'expo-apple-authentication';
import { appleEnabled, appleAuthorization } from '../src/utils/apple';
import {Alert} from '../src/utils/dialog';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView
} from 'react-native';
import { useRouter, useRootNavigationState } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { postLoginRoute } from '../src/utils/invites';
import { Spacing, BorderRadius } from '../src/utils/colors';
import * as Linking from 'expo-linking';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { user, login, loading: authLoading } = useAuth();
  const router = useRouter();
  const navigationState = useRootNavigationState();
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
  }, [user, navigationState?.key, router]);

  const [services,setServices]=useState({phone:false,password_reset:false,apple:false});
  useEffect(()=>{api.get('/api/capabilities').then(setServices).catch(()=>{});},[]);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [googleConfigured,setGoogleAvailable]=useState(false);
  const googleAvailable = googleConfigured && (Platform.OS!=='ios' || appleAvailable);
  useEffect(()=>{
    if(appleEnabled && services.apple) void Apple.isAvailableAsync().then(setAppleAvailable).catch(()=>{});
  },[services.apple]);
  async function handleAppleLogin(){
    if(loading)return;
    setLoading(true);
    try{
      const data=await api.post('/api/auth/apple/finish',await appleAuthorization());
      await login(data.token,{user_id:data.user_id,email:data.email,name:data.name});
    }catch(e:any){
      if(e.code!=='ERR_REQUEST_CANCELED') Alert.alert('Apple sign-in failed',e.message);
    }finally{setLoading(false);}
  }
  const [googlePoll,setGooglePoll]=useState('');
  useEffect(()=>{api.get('/api/auth/google/available').then(r=>setGoogleAvailable(r.available)).catch(()=>{});},[]);
  async function completeGoogle(token:string){
    setLoading(true);
    try{
      const data=await api.post('/api/auth/google/finish',{poll_token:token});
      if(data.status==='pending'){Alert.alert('Google sign-in','Complete sign-in in the browser, then tap Finish.');return;}
      setGooglePoll('');
      await login(data.token,{user_id:data.user_id,email:data.email,name:data.name});
    }catch(e:any){setGooglePoll('');Alert.alert('Google sign-in failed',e.message);}
    finally{setLoading(false);}
  }
  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/login', { email, password });
      await login(data.token, { user_id: data.user_id, email: data.email, name: data.name });
    } catch (e: any) {
      Alert.alert('Sign in failed', e.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin=async()=>{
    const popup=Platform.OS==='web'&&typeof window!=='undefined'?window.open('about:blank','_blank'):null;
    if(Platform.OS==='web'&&!popup){Alert.alert('Allow popups to sign in with Google');return;}
    setLoading(true);
    try{
      const result=await api.post('/api/auth/google/start',{});
      setGooglePoll(result.poll_token);
      if(popup){popup.opener=null;popup.location.href=result.url;}else await Linking.openURL(result.url);
    }catch(e:any){popup?.close();Alert.alert('Google sign-in failed',e.message);}
    finally{setLoading(false);}
  };
  if (authLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator accessibilityLabel="Checking session" size="large" color={Colors.primary} />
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
                accessibilityRole="button" accessibilityLabel={showPassword?'Hide password':'Show password'} testID="toggle-password-btn"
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

            {services.password_reset && <TouchableOpacity accessibilityRole="button" onPress={()=>router.push('/reset-password' as any)}><Text style={{color:Colors.primaryDark,fontWeight:'600',textAlign:'center'}}>Forgot password?</Text></TouchableOpacity>}
            {(googleAvailable || services.phone || appleAvailable) && <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.dividerLine} />
            </View>}

            {appleAvailable && <Apple.AppleAuthenticationButton
              buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={12} style={{height:52,width:'100%'}} onPress={handleAppleLogin}
            />}
            {googleAvailable && <TouchableOpacity testID="google-login-button" style={styles.googleBtn} onPress={()=>googlePoll?completeGoogle(googlePoll):handleGoogleLogin()} disabled={loading}>
              <Feather name="globe" size={20} color={Colors.primary}/>
              <Text style={styles.googleBtnText}>{googlePoll?'Finish Google sign-in':'Continue with Google'}</Text>
            </TouchableOpacity>}
            {googlePoll?<TouchableOpacity onPress={()=>setGooglePoll('')}><Text style={{textAlign:'center',color:Colors.secondary}}>Cancel Google sign-in</Text></TouchableOpacity>:null}

            {services.phone && <TouchableOpacity
              testID="phone-login-button"
              style={styles.phoneBtn}
              onPress={() => router.replace('/phone-login')}
              disabled={loading}
              activeOpacity={0.7}
            >
              <Feather name="smartphone" size={20} color={Colors.primary} />
              <Text style={styles.phoneBtnText}>Continue with Phone</Text>
            </TouchableOpacity>}
          </View>

          <TouchableOpacity
            testID="go-to-signup-btn"
            style={styles.switchAuth}
            onPress={() => router.replace('/signup')}
          >
            <Text style={styles.switchText}>
              Don’t have an account? <Text style={styles.switchTextBold}>Sign Up</Text>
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
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  scrollContent: { flexGrow: 1, paddingHorizontal: Spacing.lg, justifyContent: 'center',paddingVertical:24 },
  header: { alignItems: 'center', marginBottom: 24 },
  logoContainer: {
    width: 64, height: 64, borderRadius: 18,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
    marginBottom: Spacing.md,
    shadowColor: Colors.primary, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 8, elevation: 2,
  },
  logoText: { fontSize: 32, fontWeight: '800', color: Colors.textInverse },
  title: { fontSize: 30, fontWeight: '800', color: Colors.primary, letterSpacing: -1.5 },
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
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 56, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.sm,
    shadowColor: Colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 4, elevation: 1,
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
