import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import {MotionTouchable as TouchableOpacity} from '../src/components/Motion';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Text, TextInput,  ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { parseInvite, rememberInvite, clearInvite } from '../src/utils/invites';

export default function JoinGroup() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const { code } = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const { user, loading } = useAuth();
  const [value, setValue] = useState(code || '');
  const [preview, setPreview] = useState<{group_name: string; expires_at: string; inviter?:string; guest_name?:string; already_joined?:boolean; members?:{name:string;guest:boolean}[]} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState<string | null>(null);
  async function check(input: string) {
    const parsed = parseInvite(input);
    setError(''); setPreview(null); setChecked(null);
    if (!parsed) { setError('Enter a valid invite code or link.'); return; }
    setBusy(true);
    try {
      const data = await api.get('/api/groups/invite/' + parsed);
      setPreview(data); setChecked(parsed);
    } catch { setError('This invitation is invalid, expired, or unavailable.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (code && !loading) { const task=setTimeout(()=>{setValue(code); void check(code);},0); return ()=>clearTimeout(task); } }, [code, loading, user?.user_id]);
  async function accept() {
    if (!checked || busy) return;
    setBusy(true); setError('');
    try {
      if (!user) {
        await rememberInvite(checked);
        router.replace('/');
        return;
      }
      const result = await api.post('/api/groups/join/' + checked, {});
      await clearInvite();
      router.replace(('/group/' + result.group_id) as any);
    } catch { setError('Unable to join. The invitation may have expired or reached its limit.'); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={{flex:1,backgroundColor:Colors.background}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <TouchableOpacity accessibilityRole="button" onPress={async () => { await clearInvite(); router.replace(user ? '/(tabs)/groups' : '/'); }}><Text style={styles.link}>Cancel</Text></TouchableOpacity>
    {!preview && <><Text style={styles.title}>Join a group</Text>
    <Text style={styles.help}>Paste an invitation link or enter the code shared by your friend.</Text>
    <TextInput autoCapitalize="none" autoCorrect={false} value={value} onChangeText={v => {setValue(v);setPreview(null);setChecked(null);}} accessibilityLabel="Invitation code" placeholderTextColor={Colors.secondary} placeholder="inv_…" style={styles.input} editable={!busy}/>
    <TouchableOpacity disabled={busy || loading} style={styles.button} onPress={() => check(value)}><Text style={styles.buttonText}>Check invitation</Text></TouchableOpacity></>}
    {busy || loading ? <ActivityIndicator color={Colors.primary}/> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {preview && <View style={styles.card}>
      <Text style={{color:Colors.primary,fontWeight:'700'}}>{preview.inviter ? preview.inviter+' invited you' : 'Group invitation'}</Text>
      <Text style={styles.title}>{preview.group_name}</Text>
      <Text style={styles.help}>Expires {new Date(preview.expires_at).toLocaleDateString()}</Text>
      {preview.members?.map((m,i)=><View key={i} style={{flexDirection:'row',alignItems:'center',gap:8,minHeight:42}}>
        <Text style={{color:Colors.textPrimary,flex:1,fontWeight:'600'}}>{m.name}</Text>
        <Text style={{color:m.guest?Colors.secondary:Colors.primary}}>{m.guest?'Guest':'✓ Member'}</Text>
      </View>)}
      {preview.guest_name && !preview.already_joined && <Text style={styles.help}>Only continue if you are {preview.guest_name}. Their existing expenses and balance will be linked to your account.</Text>}
      {!preview.guest_name && preview.members?.some(m=>m.guest) && !preview.already_joined && <Text style={styles.help}>Listed as a guest? Ask the owner for your private invite to keep your balance.</Text>}
      <TouchableOpacity accessibilityRole="button" testID="join-confirm" disabled={busy || loading} style={styles.button} onPress={accept}><Text style={styles.buttonText}>{!user ? 'Sign in to join' : preview.already_joined ? 'Open group' : preview.guest_name ? 'Join as '+preview.guest_name : 'Accept & join'}</Text></TouchableOpacity>
    </View>}
  </ScrollView></SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({
  page:{flexGrow:1,padding:24,gap:16,backgroundColor:Colors.background},
  title:{fontSize:26,fontWeight:'700',color:Colors.textPrimary},
  help:{fontSize:15,color:Colors.secondary,lineHeight:22},
  input:{borderWidth:1,borderColor:Colors.border,borderRadius:12,padding:14,color:Colors.textPrimary},
  button:{backgroundColor:Colors.primary,padding:16,borderRadius:12,alignItems:'center'},
  buttonText:{fontWeight:'700',color:Colors.textInverse},link:{minHeight:44,paddingVertical:12,color:Colors.primary,fontWeight:'600'},
  error:{color:Colors.danger},card:{borderWidth:1,borderColor:Colors.border,borderRadius:16,padding:16,gap:12}
});
