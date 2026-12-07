import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { Colors } from '../src/utils/colors';
import { Group, Expense, Settlement } from '../src/types';

type Deleted = Expense & {deleted_at: string};
export default function GroupHistory() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const router = useRouter();
  const {user}=useAuth();
  const { groupId } = useLocalSearchParams<{groupId:string}>();
  const [group, setGroup] = useState<Group | null>(null);
  const [payments, setPayments] = useState<Settlement[]>([]);
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [g,p,d] = await Promise.all([api.get('/api/groups/'+groupId),api.get('/api/settlements?group_id='+encodeURIComponent(groupId)),api.get('/api/groups/'+groupId+'/deleted-expenses')]);
      setGroup(g);setPayments(p);setDeleted(d);
    } catch {setError('Unable to load history. Pull to retry.');}
    finally {setLoading(false);}
  },[groupId]);
  useFocusEffect(useCallback(()=>{void load();},[load]));
  const name = (uid:string) => group?.members.find(m=>m.user_id===uid)?.name || 'Former member';
  async function restore(id:string) {
    if(busy) return;
    setBusy(id);
    try {await api.post('/api/expenses/'+id+'/restore',{}); await load();}
    catch(e:any){Alert.alert('Restore failed',e.message);}
    finally{setBusy('');}
  }
  async function voidPayment(id:string){
    if(busy)return;setBusy(id);
    try{await api.post('/api/settlements/'+id+'/void',{reason:'Incorrect recorded payment'});await load();}
    catch(e:any){Alert.alert('Correction failed',e.message);}finally{setBusy('');}
  }
  return <SafeAreaView style={styles.page}>
    <View style={styles.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={()=>router.back()}><Feather name="arrow-left" size={24} color={Colors.textPrimary}/></TouchableOpacity><Text style={styles.title}>Transaction history</Text></View>
    <ScrollView contentContainerStyle={styles.body} refreshControl={<RefreshControl refreshing={loading} onRefresh={load}/>}>
      {error ? <Text style={{color:Colors.danger}}>{error}</Text>:null}
      <Text style={styles.heading}>Recorded payments</Text>
      {!loading && !payments.length && <Text style={styles.muted}>No payments recorded.</Text>}
      {payments.map(p=><View key={p.settlement_id} style={styles.card}>
        <Text style={styles.name}>{name(p.from_user)} → {name(p.to_user)}</Text><Text style={styles.amount}>{p.currency} {p.amount.toFixed(2)}</Text><Text style={styles.muted}>{new Date(p.created_at).toLocaleString()}</Text>{p.voided_at?<Text style={{color:Colors.danger}}>Voided · {p.void_reason}</Text>:user&&(p.from_user===user.user_id||p.to_user===user.user_id)?<TouchableOpacity disabled={!!busy} onPress={()=>Alert.alert('Void recorded payment?','This reverses the ledger entry, not the real payment.',[{text:'Cancel',style:'cancel'},{text:'Void',style:'destructive',onPress:()=>voidPayment(p.settlement_id)}])}><Text style={{color:Colors.danger,fontWeight:'600'}}>Void incorrect payment</Text></TouchableOpacity>:null}
      </View>)}
      <Text style={styles.heading}>Recently deleted expenses</Text>
      {!loading && !deleted.length && <Text style={styles.muted}>No deleted expenses.</Text>}
      {deleted.map(e=><View key={e.expense_id} style={styles.card}><Text style={styles.name}>{e.description}</Text><Text style={styles.amount}>{e.currency} {e.amount.toFixed(2)}</Text><Text style={styles.muted}>Deleted {new Date(e.deleted_at).toLocaleString()}</Text>
        <TouchableOpacity disabled={!!busy} accessibilityRole="button" onPress={()=>restore(e.expense_id)} style={styles.button}>{busy===e.expense_id?<ActivityIndicator color={Colors.textInverse}/>:<Text style={styles.buttonText}>Restore expense</Text>}</TouchableOpacity></View>)}
    </ScrollView>
  </SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},header:{padding:20,flexDirection:'row',gap:16,alignItems:'center'},title:{fontSize:22,fontWeight:'700',color:Colors.textPrimary},body:{padding:20,gap:12},heading:{fontSize:16,fontWeight:'700',color:Colors.textPrimary,marginTop:12},card:{padding:16,backgroundColor:Colors.surface,borderRadius:12,gap:6},name:{fontSize:16,fontWeight:'600',color:Colors.textPrimary},amount:{fontSize:18,fontWeight:'700',color:Colors.textPrimary},muted:{fontSize:13,color:Colors.textSecondary},button:{padding:12,borderRadius:8,backgroundColor:Colors.primary,alignItems:'center'},buttonText:{fontWeight:'700',color:Colors.textInverse}});
