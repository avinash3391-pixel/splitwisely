import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React,{useState} from 'react';
import {View,Text,TextInput,TouchableOpacity,ActivityIndicator,StyleSheet,ScrollView,Alert} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {api} from '../src/utils/api';
import {Colors} from '../src/utils/colors';
export default function ResetPassword(){
  const {Colors,styles}=useUiStyles(makeStyles);
  const router=useRouter();
  const [email,setEmail]=useState(''),[challenge,setChallenge]=useState(''),[code,setCode]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(){
    if(busy)return;
    setError('');
    if(!email.trim()){setError('Enter your email.');return;}
    if(challenge&&(!/^\d{6}$/.test(code)||password.length<8||password!==confirm)){setError('Enter the six-digit code and matching passwords of at least 8 characters.');return;}
    setBusy(true);
    try{
      if(!challenge){const result=await api.post('/api/auth/password-reset/request',{email:email.trim()});setChallenge(result.challenge_id);}
      else{await api.post('/api/auth/password-reset/confirm',{challenge_id:challenge,code,password});Alert.alert('Password changed','Sign in with your new password.');router.replace('/');}
    }catch(e:any){setError(e.message||'Unable to continue.');}finally{setBusy(false);}
  }
  return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
    <TouchableOpacity onPress={()=>router.back()}><Text style={styles.link}>Back to sign in</Text></TouchableOpacity>
    <Text style={styles.title}>{challenge?'Choose a new password':'Reset password'}</Text>
    <Text style={styles.help}>{challenge?'If your email is registered, a verification code has been sent.':'Enter the email used for your account.'}</Text>
    <TextInput accessibilityLabel="Email" autoCapitalize="none" keyboardType="email-address" editable={!challenge&&!busy} value={email} onChangeText={setEmail} placeholder="Email address" style={styles.input}/>
    {challenge?<><TextInput accessibilityLabel="Verification code" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode} placeholder="Verification code" style={styles.input}/>
    <TextInput accessibilityLabel="New password" secureTextEntry value={password} onChangeText={setPassword} placeholder="New password" style={styles.input}/>
    <TextInput accessibilityLabel="Confirm password" secureTextEntry value={confirm} onChangeText={setConfirm} placeholder="Confirm password" style={styles.input}/>
    <TouchableOpacity onPress={()=>{setChallenge('');setCode('');}}><Text style={styles.link}>Change email or resend code</Text></TouchableOpacity></>:null}
    {error?<Text accessibilityRole="alert" style={{color:Colors.danger}}>{error}</Text>:null}
    <TouchableOpacity disabled={busy} onPress={submit} style={styles.button}>{busy?<ActivityIndicator color={Colors.textInverse}/>:<Text style={styles.buttonText}>{challenge?'Reset password':'Send verification code'}</Text>}</TouchableOpacity>
  </ScrollView></SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},body:{padding:24,gap:16},title:{fontSize:28,fontWeight:'700',color:Colors.textPrimary},help:{fontSize:15,lineHeight:22,color:Colors.textSecondary},input:{padding:14,borderWidth:1,borderColor:Colors.border,borderRadius:12,backgroundColor:Colors.surface,color:Colors.textPrimary},button:{backgroundColor:Colors.primary,padding:16,borderRadius:12,alignItems:'center'},buttonText:{color:Colors.textInverse,fontWeight:'700'},link:{color:Colors.primaryDark,fontWeight:'700'}});
