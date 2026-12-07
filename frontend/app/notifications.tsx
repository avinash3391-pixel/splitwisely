import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React,{useState,useCallback} from 'react';
import {View,Text,TouchableOpacity,ScrollView,StyleSheet,RefreshControl} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter,useFocusEffect} from 'expo-router';
import {Feather} from '@expo/vector-icons';
import {api} from '../src/utils/api';
import {Colors} from '../src/utils/colors';
type Notice={notification_id:string;title:string;message:string;created_at:string;read_at:string|null;action_url:string};
export default function NotificationsScreen(){
  const {Colors,styles}=useUiStyles(makeStyles);
  const router=useRouter();
  const [rows,setRows]=useState<Notice[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const load=useCallback(async()=>{setLoading(true);setError('');try{setRows(await api.get('/api/notifications'));}catch{setError('Unable to load notifications. Pull to retry.');}finally{setLoading(false);}},[]);
  useFocusEffect(useCallback(()=>{void load();},[load]));
  async function read(row:Notice){
    try{await api.post('/api/notifications/'+row.notification_id+'/read',{});setRows(old=>old.map(n=>n.notification_id===row.notification_id?{...n,read_at:new Date().toISOString()}:n));}catch{setError('Could not mark as read.');return;}
    if(/^\/group\/[A-Za-z0-9_]+$/.test(row.action_url)||row.action_url==='/friends')router.push(row.action_url as any);
  }
  async function readAll(){try{await api.post('/api/notifications/read-all',{});await load();}catch{setError('Could not mark notifications as read.');}}
  return <SafeAreaView style={styles.page}>
    <View style={styles.header}><TouchableOpacity accessibilityLabel="Back" onPress={()=>router.back()}><Feather name="arrow-left" size={24} color={Colors.textPrimary}/></TouchableOpacity><Text style={styles.title}>Notifications</Text><TouchableOpacity onPress={readAll}><Text style={styles.link}>Read all</Text></TouchableOpacity></View>
    <ScrollView contentContainerStyle={styles.body} refreshControl={<RefreshControl refreshing={loading} onRefresh={load}/>}>
      {error?<Text style={{color:Colors.danger}}>{error}</Text>:null}
      {!loading&&!rows.length?<Text style={styles.muted}>You're all caught up.</Text>:null}
      {rows.map(n=><TouchableOpacity key={n.notification_id} accessibilityRole="button" onPress={()=>read(n)} style={[styles.card,!n.read_at&&{borderLeftColor:Colors.primaryDark,borderLeftWidth:4}]}>
        <Text style={styles.name}>{!n.read_at?'● ':''}{n.title}</Text><Text style={styles.message}>{n.message}</Text><Text style={styles.muted}>{new Date(n.created_at).toLocaleString()}</Text>
      </TouchableOpacity>)}
    </ScrollView>
  </SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},header:{flexDirection:'row',alignItems:'center',gap:12,padding:20},title:{flex:1,fontSize:22,fontWeight:'700',color:Colors.textPrimary},link:{color:Colors.primaryDark,fontWeight:'700'},body:{padding:20,gap:12},card:{padding:16,borderRadius:12,backgroundColor:Colors.surface,gap:6},name:{fontSize:16,fontWeight:'700',color:Colors.textPrimary},message:{fontSize:15,color:Colors.textPrimary},muted:{fontSize:13,color:Colors.textSecondary}});
