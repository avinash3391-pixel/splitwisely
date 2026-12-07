import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React,{useState,useCallback} from 'react';
import {Text,View,TouchableOpacity,ScrollView,StyleSheet,Alert,ActivityIndicator} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter,useFocusEffect} from 'expo-router';
import {useAuth} from '../src/context/AuthContext';
import {pendingExpenses,syncExpenses,discardExpense} from '../src/utils/offline';
import {Colors} from '../src/utils/colors';
export default function Outbox(){
  const {Colors,styles:st}=useUiStyles(makeStyles);
  const {user}=useAuth(),router=useRouter();
  const [rows,setRows]=useState<any[]>([]),[busy,setBusy]=useState(false);
  const load=useCallback(async()=>{if(user)setRows(await pendingExpenses(user.user_id));},[user?.user_id]);
  useFocusEffect(useCallback(()=>{void load().catch(e=>Alert.alert('Offline storage error',e.message));},[load]));
  async function sync(){if(!user||busy)return;setBusy(true);try{setRows(await syncExpenses(user.user_id));}catch(e:any){Alert.alert('Sync failed',e.message);}finally{setBusy(false);}}
  return <SafeAreaView style={st.page}><ScrollView contentContainerStyle={st.body}>
  <TouchableOpacity onPress={()=>router.back()}><Text style={st.link}>Back</Text></TouchableOpacity><Text style={st.title}>Pending expenses</Text><Text style={st.muted}>Pending entries are encrypted on this device and are not included in server balances until synchronized. Conflicts need review.</Text>
  <TouchableOpacity disabled={busy} onPress={sync} style={st.btn}>{busy?<ActivityIndicator color={Colors.textInverse}/>:<Text style={st.btnText}>Sync now</Text>}</TouchableOpacity>
  {!rows.length&&<Text style={st.muted}>No pending expenses.</Text>}
  {rows.map(row=><View key={row.id} style={st.card}><Text style={st.name}>{row.payload.description}</Text><Text style={{color:Colors.textPrimary}}>{row.payload.currency} {row.payload.amount}</Text><Text style={{color:row.state==='conflict'?Colors.danger:Colors.textSecondary}}>{row.state==='conflict'?'Needs review: '+row.error:'Waiting to synchronize'}</Text>
  <TouchableOpacity disabled={busy} onPress={()=>Alert.alert('Discard local entry?','This removes the local copy only. If a request reached the server, check the group history before creating a replacement.',[{text:'Cancel'},{text:'Discard',style:'destructive',onPress:async()=>{if(user){await discardExpense(user.user_id,row.id);await load();}}}])}><Text style={{color:Colors.danger,fontWeight:'600'}}>Discard local copy</Text></TouchableOpacity></View>)}
  </ScrollView></SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},body:{padding:24,gap:14},title:{fontSize:27,fontWeight:'800',color:Colors.textPrimary},muted:{color:Colors.textSecondary,lineHeight:21},link:{color:Colors.primaryDark,fontWeight:'700'},btn:{padding:14,borderRadius:12,backgroundColor:Colors.primary,alignItems:'center'},btnText:{color:Colors.textInverse,fontWeight:'700'},card:{padding:16,gap:8,borderRadius:12,backgroundColor:Colors.surface},name:{fontSize:17,fontWeight:'700',color:Colors.textPrimary}});
