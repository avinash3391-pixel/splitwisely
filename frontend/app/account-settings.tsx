import {appleAuthorization} from '../src/utils/apple';
import {Alert} from '../src/utils/dialog';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React,{useState} from 'react';
import {View,Text,TextInput,TouchableOpacity,ScrollView,Switch,StyleSheet} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {useAuth} from '../src/context/AuthContext';
import {api} from '../src/utils/api';
import {clearOffline,pendingExpenses} from '../src/utils/offline';
import {exportFile,exportExcel} from '../src/utils/exportFile';
export default function AccountSettings(){
  const {Colors,styles:st}=useUiStyles(makeStyles);
  const {user,refreshUser,logout}=useAuth(),router=useRouter();
  const [push,setPush]=useState(user?.notification_preferences?.push_enabled!==false),[split,setSplit]=useState(user?.default_split||'equal'),[upi,setUpi]=useState(user?.upi_id||''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false);
  async function run(work:()=>Promise<void>){if(busy)return;setBusy(true);try{await work();}catch(e:any){Alert.alert('Unable to continue',e.message);}finally{setBusy(false);}}
  return <SafeAreaView style={st.page}><ScrollView contentContainerStyle={st.body}>
    <TouchableOpacity onPress={()=>router.back()}><Text style={st.link}>Back</Text></TouchableOpacity><Text style={st.title}>Privacy & preferences</Text>
    <View style={st.card}><Text style={st.heading}>Push notifications</Text><Switch accessibilityLabel="Push notifications" value={push} onValueChange={setPush}/><Text style={st.muted}>In-app activity remains available when device alerts are disabled.</Text></View>
    <View style={st.card}><Text style={st.heading}>Default split method</Text>{['equal','percentage','shares','exact'].map(v=><TouchableOpacity key={v} onPress={()=>setSplit(v)}><Text style={[st.link,{paddingVertical:8}]}>{split===v?'✓ ':''}{v}</Text></TouchableOpacity>)}</View>
    <View style={st.card}><Text style={st.heading}>UPI payment address</Text><TextInput value={upi} onChangeText={setUpi} autoCapitalize="none" autoCorrect={false} placeholder="name@bank" style={st.input}/><Text style={st.muted}>Shared with group members for external payment. Splitwisely does not verify payment success.</Text></View>
    <TouchableOpacity disabled={busy} style={st.button} onPress={()=>run(async()=>{await api.put('/api/account/preferences',{push_enabled:push,default_split:split,upi_id:upi});await refreshUser();Alert.alert('Preferences saved');})}><Text style={st.btnText}>Save preferences</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="link" onPress={()=>router.push('/privacy')} style={st.card}><Text style={st.link}>Privacy & account deletion</Text></TouchableOpacity>
    <TouchableOpacity testID="account-excel" accessibilityRole="button" disabled={busy} style={st.card} onPress={()=>run(()=>exportExcel())}>
      <Text style={st.link}>Download Excel (.xlsx)</Text>
      <Text style={st.muted}>All groups · expenses, shares, balances and payments by currency. Keep this file private.</Text>
    </TouchableOpacity>
    <TouchableOpacity disabled={busy} style={st.card} onPress={()=>run(async()=>{const data=await api.get('/api/account/export');await exportFile('splitwisely-account.json',JSON.stringify(data,null,2),'application/json');})}><Text style={st.link}>Export my data (JSON)</Text><Text style={st.muted}>Contains private financial data. Store it securely.</Text></TouchableOpacity>
    <TouchableOpacity style={st.card} onPress={()=>router.push('/currency-quote' as any)}><Text style={st.link}>Currency conversion & historical quotes</Text></TouchableOpacity>
    <View style={st.card}><Text style={[st.heading,{color:Colors.danger}]}>Delete account</Text><Text style={st.muted}>Sign in again first. Resolve outstanding balances and transfer shared group ownership. Your profile and credentials will be removed; shared transaction records remain for other participants. Free-text records may still contain personal information.</Text><TextInput value={confirmation} onChangeText={setConfirmation} placeholder="Type DELETE" autoCapitalize="characters" style={st.input}/>
    <TouchableOpacity disabled={busy||confirmation!=='DELETE'} onPress={()=>run(async()=>{if(user&&(await pendingExpenses(user.user_id)).length)throw new Error('Resolve pending expenses before deleting your account');const profile=await api.get('/api/auth/me');const auth=profile.uses_apple?await appleAuthorization():{};await api.post('/api/account/delete',{confirm:confirmation,...auth});if(user)await clearOffline(user.user_id).catch(()=>{});await logout();router.replace('/');})}><Text style={{color:Colors.danger,fontWeight:'700',opacity:confirmation==='DELETE'?1:.4}}>Permanently delete account</Text></TouchableOpacity></View>
  </ScrollView></SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},body:{padding:24,gap:16},title:{fontSize:28,fontWeight:'800',color:Colors.textPrimary},heading:{fontSize:17,fontWeight:'700',color:Colors.textPrimary},card:{padding:16,borderRadius:14,backgroundColor:Colors.surface,gap:12},muted:{color:Colors.textSecondary,lineHeight:21},link:{color:Colors.primaryDark,fontWeight:'700'},input:{borderWidth:1,borderColor:Colors.border,borderRadius:10,padding:12,color:Colors.textPrimary},button:{backgroundColor:Colors.primary,padding:16,borderRadius:12,alignItems:'center'},btnText:{color:Colors.textInverse,fontWeight:'700'}});
