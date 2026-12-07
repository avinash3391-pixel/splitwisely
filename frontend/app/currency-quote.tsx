import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React,{useState} from 'react';
import {View,Text,TextInput,TouchableOpacity,ScrollView,StyleSheet,ActivityIndicator} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {storeReceiptDraft} from '../src/utils/receiptDraft';
import {api} from '../src/utils/api';
import {Colors} from '../src/utils/colors';
export default function CurrencyQuote(){
  const {Colors,styles:st}=useUiStyles(makeStyles);
 const router=useRouter();const [amount,setAmount]=useState('100'),[from,setFrom]=useState('USD'),[to,setTo]=useState('INR'),[date,setDate]=useState(''),[busy,setBusy]=useState(false),[result,setResult]=useState<any>(null),[error,setError]=useState('');
 async function quote(){setBusy(true);setResult(null);setError('');try{setResult(await api.post(date?'/api/currency/historical-quote':'/api/currency/convert',{amount:Number(amount),from:from.toUpperCase(),to:to.toUpperCase(),date}));}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 return <SafeAreaView style={st.page}><ScrollView contentContainerStyle={st.body}><TouchableOpacity onPress={()=>router.back()}><Text style={st.link}>Back</Text></TouchableOpacity><Text style={st.title}>Currency conversion</Text><Text style={st.help}>Get a current or historical rate. Quotes do not modify existing expenses or balances.</Text>
 { [{label:'Amount',value:amount,set:setAmount},{label:'From currency',value:from,set:setFrom},{label:'To currency',value:to,set:setTo},{label:'Historical date (YYYY-MM-DD; blank for latest)',value:date,set:setDate}].map(f=><View key={f.label}><Text style={st.help}>{f.label}</Text><TextInput value={f.value} onChangeText={f.set} style={st.input}/></View>)}
 <TouchableOpacity onPress={quote} disabled={busy} style={st.button}>{busy?<ActivityIndicator color={Colors.textInverse}/>:<Text style={st.buttonText}>Get exchange rate</Text>}</TouchableOpacity>{error?<Text style={{color:Colors.danger}}>{error}</Text>:null}{result&&<View style={st.card}><Text style={st.title}>{result.to||result.to_currency} {result.converted_amount}</Text><Text>Rate: {result.rate}</Text><Text style={st.help}>{result.date||result.last_updated||'Same currency'} · Review before recording</Text>{result.quote_id&&<TouchableOpacity onPress={()=>{storeReceiptDraft({items:[],description:'',amount:String(result.converted_amount),currency:result.to,category:'Others',date:result.date,fxQuoteId:result.quote_id});router.push('/add-expense');}}><Text style={st.link}>Use this historical conversion in a new expense</Text></TouchableOpacity>}</View>}</ScrollView></SafeAreaView>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({page:{flex:1,backgroundColor:Colors.background},body:{padding:24,gap:16},title:{fontSize:26,fontWeight:'800',color:Colors.textPrimary},link:{color:Colors.primaryDark,fontWeight:'700'},help:{color:Colors.textSecondary,lineHeight:22},input:{backgroundColor:Colors.surface,padding:14,borderRadius:12,borderWidth:1,borderColor:Colors.border},button:{backgroundColor:Colors.primary,padding:16,borderRadius:12,alignItems:'center'},buttonText:{color:Colors.textInverse,fontWeight:'700'},card:{padding:16,gap:8,backgroundColor:Colors.surface,borderRadius:14}});
