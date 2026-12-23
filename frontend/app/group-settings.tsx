import {Alert} from '../src/utils/dialog';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React,{useState,useCallback} from 'react';
import {View,Text,TextInput,TouchableOpacity,ScrollView,StyleSheet,Switch,Platform,Share} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter,useLocalSearchParams,useFocusEffect} from 'expo-router';
import {useAuth} from '../src/context/AuthContext';
import {api} from '../src/utils/api';
import {Group} from '../src/types';
import {exportFile,exportExcel} from '../src/utils/exportFile';
export default function GroupSettings(){
  const [now,setNow]=useState(Date.now);
  const {Colors,styles:st}=useUiStyles(makeStyles);
  const {groupId}=useLocalSearchParams<{groupId:string}>(),router=useRouter(),{user}=useAuth();
  const [group,setGroup]=useState<Group|null>(null),[name,setName]=useState(''),[type,setType]=useState('other'),[archived,setArchived]=useState(false),[invites,setInvites]=useState<any[]>([]),[busy,setBusy]=useState(false),[identifier,setIdentifier]=useState('');
  const base='/api/groups/'+groupId;
  const load=useCallback(async()=>{try{const g=await api.get(base);setNow(Date.now());setGroup(g);setName(g.name);setType(g.type||'other');setArchived(!!g.archived);if(g.created_by===user?.user_id&&g.kind!=='friend')setInvites(await api.get(base+'/invites'));}catch(e:any){Alert.alert('Unable to load group',e.message);}},[base,user]);
  useFocusEffect(useCallback(()=>{void load();},[load]));
  async function run(work:()=>Promise<void>){if(busy)return;setBusy(true);try{await work();await load();}catch(e:any){Alert.alert('Unable to update group',e.message);}finally{setBusy(false);}}
  async function shareSummary(){
    const summary=await api.get(base+'/export?format=json');
    const lines=[summary.group_name,summary.total_expenses+' expenses'];
    for(const row of summary.by_currency){
      const money=(value:number)=>value.toLocaleString('en-IN',{style:'currency',currency:row.currency});
      lines.push('',row.currency+' · '+money(row.total_amount));
      for(const cat of row.category_breakdown)lines.push(cat.category+' · '+money(cat.total));
      for(const person of row.current_balances)lines.push(person.name+' · '+money(person.balance));
      for(const debt of row.settlements_needed)lines.push(debt.from+' owes '+debt.to+' '+money(debt.amount));
    }
    const message=lines.join('\n');
    if(Platform.OS==='web'){
      await navigator.clipboard.writeText(message);
      Alert.alert('Summary copied');
    }else await Share.share({message,title:summary.group_name});
  }
  const owner=group?.created_by===user?.user_id;
  const link=(label:string,onPress:()=>void,danger=false)=><TouchableOpacity disabled={busy} onPress={onPress} style={{paddingVertical:10}}><Text style={{fontWeight:'700',color:danger?Colors.danger:Colors.primaryDark}}>{label}</Text></TouchableOpacity>;
  return <SafeAreaView style={st.page}><ScrollView contentContainerStyle={st.body}>{link('Back',()=>router.back())}<Text style={st.title}>Group settings</Text>
    {group&&<><View style={st.card}><Text style={st.heading}>{group.name}</Text>{owner&&group.kind!=='friend'&&<><TextInput accessibilityLabel="Group name" value={name} onChangeText={setName} style={st.input}/>{['trip','home','couple','other'].map(v=>link((type===v?'✓ ':'')+v,()=>setType(v)))}<Text style={{color:Colors.textPrimary}}>Archive (read-only)</Text><Switch accessibilityLabel="Archive group" value={archived} onValueChange={setArchived}/>{link('Save settings',()=>run(async()=>{await api.put(base+'/settings',{name,type,archived});}))}</>}</View>
    <View style={st.card}><Text style={st.heading}>Members</Text>{group.members.map(m=><View key={m.user_id} style={{borderBottomWidth:1,borderColor:Colors.border}}><Text style={st.heading}>{m.name}{m.user_id===group.created_by?' · Owner':''}</Text>{group.kind!=='friend'&&owner&&m.user_id!==user?.user_id&&!m.inactive&&<>{!m.guest&&link('Transfer ownership',()=>Alert.alert('Transfer ownership?','The other member becomes the owner.',[{text:'Cancel'},{text:'Transfer',onPress:()=>run(async()=>{await api.put(base+'/settings',{owner_id:m.user_id});})}]))}{link('Remove unused member',()=>run(async()=>{await api.delete(base+'/members/'+m.user_id);}),true)}</>}{!owner&&m.user_id===user?.user_id&&group.kind!=='friend'&&link('Leave group (no financial history)',()=>run(async()=>{await api.delete(base+'/members/'+m.user_id);router.replace('/(tabs)/groups');}),true)}</View>)}
    {group.kind!=='friend'&&!group.archived&&<><TextInput value={identifier} onChangeText={setIdentifier} autoCapitalize="none" placeholder="Email or phone" style={st.input}/>{link('Add member',()=>run(async()=>{await api.post(base+'/members',{identifier});setIdentifier('');}))}</>}</View>
    {owner&&group.kind!=='friend'&&<View style={st.card}><Text style={st.heading}>Invitation links</Text>{invites.map(i=><View key={i.invite_code}><Text selectable style={{color:Colors.textPrimary}}>{i.guest_id?'Private guest link':'Group link'} · {i.invite_code} · {i.uses}/{i.max_uses} · {!i.active?'Revoked':i.uses>=i.max_uses?'Used':Date.parse(i.expires_at)<=now?'Expired':'Active'}</Text>{i.active&&link('Revoke',()=>run(async()=>{await api.delete(base+'/invites/'+i.invite_code);}),true)}</View>)}</View>}
    <View style={st.card}><Text style={st.heading}>Export</Text>{link('Download Excel (.xlsx)',()=>run(()=>exportExcel(group.group_id)))}{link(Platform.OS==='web'?'Copy expense summary':'Share expense summary',()=>run(shareSummary))}{link('Download CSV',()=>run(async()=>{const csv=await api.fetch(base+'/export?format=csv');await exportFile('splitwisely-group.csv',csv,'text/csv');}))}{link('Download JSON',()=>run(async()=>{const data=await api.get(base+'/export');await exportFile('splitwisely-group.json',JSON.stringify(data,null,2),'application/json');}))}</View></>}
  </ScrollView></SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},body:{padding:20,gap:12},title:{fontSize:26,fontWeight:'800',color:Colors.textPrimary},heading:{fontSize:16,fontWeight:'700',color:Colors.textPrimary},card:{padding:16,borderRadius:12,backgroundColor:Colors.surface,gap:8},input:{borderWidth:1,borderColor:Colors.border,borderRadius:8,padding:12,color:Colors.textPrimary}});
