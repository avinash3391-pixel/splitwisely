import {Alert} from '../src/utils/dialog';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState, useRef } from 'react';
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

const COUNTRY_CODES = [
  { code: '+1', country: 'US/Canada' },
  { code: '+44', country: 'UK' },
  { code: '+91', country: 'India' },
  { code: '+81', country: 'Japan' },
  { code: '+86', country: 'China' },
  { code: '+61', country: 'Australia' },
  { code: '+49', country: 'Germany' },
  { code: '+33', country: 'France' },
  { code: '+55', country: 'Brazil' },
  { code: '+52', country: 'Mexico' },
];

export default function PhoneLoginScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const { login } = useAuth();
  const router = useRouter();
  const otpInputs = useRef<React.ComponentRef<typeof TextInput>[]>([]);

  const fullPhoneNumber = `${countryCode}${phoneNumber.replace(/\D/g, '')}`;

  const handleSendOTP = async () => {
    if (phoneNumber.length < 6) {
      Alert.alert('Error', 'Please enter a valid phone number');
      return;
    }
    setLoading(true);
    try {
      const result = await api.post('/api/auth/phone/send-otp', { phone_number: fullPhoneNumber });
      if (result.mock) {
        Alert.alert('Development Mode', 'Use code: 123456');
      }
      setStep('otp');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (value: string, index: number) => {
    if(loading || !/^\d*$/.test(value))return;
    if(value.length===6){setOtp(value.split(''));void handleVerifyOTP(value);return;}
    value=value.slice(-1);
    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    // Auto-focus next input
    if (value && index < 5) {
      otpInputs.current[index + 1]?.focus();
    }

    // Auto-submit when complete
    if (newOtp.every(digit => digit) && newOtp.join('').length === 6) {
      handleVerifyOTP(newOtp.join(''));
    }
  };

  const handleOtpKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOTP = async (code?: string) => {
    const otpCode = code || otp.join('');
    if (otpCode.length !== 6) {
      Alert.alert('Error', 'Please enter complete OTP');
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/phone/login', {
        phone_number: fullPhoneNumber,
        code: otpCode
      });
      await login(data.token, {
        user_id: data.user_id,
        email: data.email,
        name: data.name,
        phone_number: data.phone_number
      });
      router.replace(await postLoginRoute() as any);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Invalid OTP');
      setOtp(['', '', '', '', '', '']);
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
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Back Button */}
          <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/')}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.iconContainer}>
              <Feather name="smartphone" size={32} color={Colors.primary} />
            </View>
            <Text style={styles.title}>
              {step === 'phone' ? 'Enter your phone' : 'Verify OTP'}
            </Text>
            <Text style={styles.subtitle}>
              {step === 'phone'
                ? "We'll send you a verification code"
                : `Code sent to ${fullPhoneNumber}`}
            </Text>
          </View>

          {step === 'phone' ? (
            <View style={styles.form}>
              {/* Country Code Picker */}
              <TouchableOpacity
                style={styles.countryPicker}
                onPress={() => setShowCountryPicker(!showCountryPicker)}
              >
                <Text style={styles.countryCode}>{countryCode}</Text>
                <Feather name="chevron-down" size={20} color={Colors.secondary} />
              </TouchableOpacity>

              {showCountryPicker && (
                <View style={styles.countryList}>
                  {COUNTRY_CODES.map((item) => (
                    <TouchableOpacity
                      key={item.code}
                      style={styles.countryItem}
                      onPress={() => {
                        setCountryCode(item.code);
                        setShowCountryPicker(false);
                      }}
                    >
                      <Text style={styles.countryItemCode}>{item.code}</Text>
                      <Text style={styles.countryItemName}>{item.country}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* Phone Input */}
              <View style={styles.phoneInputContainer}>
                <Text style={styles.phonePrefix}>{countryCode}</Text>
                <TextInput
                  style={styles.phoneInput}
                  placeholder="Phone number"
                  placeholderTextColor={Colors.secondary}
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                  keyboardType="phone-pad"
                  autoFocus
                />
              </View>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSendOTP}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.textInverse} />
                ) : (
                  <Text style={styles.primaryBtnText}>Send OTP</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              {/* OTP Input */}
              <View style={styles.otpContainer}>
                {otp.map((digit, index) => (
                  <TextInput
                    key={index}
                    ref={(ref) => { if (ref) otpInputs.current[index] = ref; }}
                    style={[styles.otpInput, digit && styles.otpInputFilled]}
                    value={digit}
                    onChangeText={(value) => handleOtpChange(value, index)}
                    onKeyPress={(e) => handleOtpKeyPress(e, index)}
                    keyboardType="number-pad"
                    maxLength={index===0?6:1}
                    accessibilityLabel={'Verification digit '+(index+1)}
                    autoComplete={index===0?'one-time-code':'off'}
                    autoFocus={index === 0}
                  />
                ))}
              </View>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => handleVerifyOTP()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.textInverse} />
                ) : (
                  <Text style={styles.primaryBtnText}>Verify & Login</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.resendBtn}
                onPress={() => {
                  setOtp(['', '', '', '', '', '']);
                  handleSendOTP();
                }}
              >
                <Text style={styles.resendText}>Didn’t receive code? Resend</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.changeNumberBtn}
                onPress={() => {
                  setStep('phone');
                  setOtp(['', '', '', '', '', '']);
                }}
              >
                <Text style={styles.changeNumberText}>Change phone number</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  content: { flexGrow:1,paddingHorizontal:20,paddingBottom:24 },
  backBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.surface, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.md,
  },
  header: { alignItems: 'center', marginTop: 24, marginBottom: Spacing.xl },
  iconContainer: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: Colors.primaryLight, justifyContent: 'center', alignItems: 'center',
    marginBottom: Spacing.md,
  },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  subtitle: { fontSize: 16, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  form: { gap: Spacing.md },
  countryPicker: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border,
  },
  countryCode: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary },
  countryList: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, maxHeight: 200,
  },
  countryItem: {
    flexDirection: 'row', alignItems: 'center', padding: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  countryItemCode: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary, width: 50 },
  countryItemName: { fontSize: 14, color: Colors.textSecondary },
  phoneInputContainer: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.md,
  },
  phonePrefix: { fontSize: 18, fontWeight: '600', color: Colors.textSecondary, marginRight: Spacing.sm },
  phoneInput: { flex: 1, minWidth: 0, width: 0, fontSize: 18, color: Colors.textPrimary, paddingVertical: Spacing.md },
  primaryBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 56, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.md,
  },
  primaryBtnText: { color: Colors.textInverse, fontSize: 17, fontWeight: '600' },
  otpContainer: {
    flexDirection: 'row', width:'100%', maxWidth:352, alignSelf:'center', gap: Spacing.sm,
  },
  otpInput: {
    flex: 1, width: 0, minWidth: 0, height: 52, paddingHorizontal: 0,
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 2, borderColor: Colors.border,
    fontSize: 24, fontWeight: '700', textAlign: 'center', color: Colors.textPrimary,
  },
  otpInputFilled: { borderColor: Colors.primary },
  resendBtn: { alignItems: 'center', marginTop: Spacing.md },
  resendText: { fontSize: 15, color: Colors.primary, fontWeight: '600' },
  changeNumberBtn: { alignItems: 'center', marginTop: Spacing.sm },
  changeNumberText: { fontSize: 15, color: Colors.textSecondary },
});
