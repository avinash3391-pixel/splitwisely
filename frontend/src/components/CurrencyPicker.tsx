import {useUiStyles, type Palette} from '../context/AppearanceContext';
import React,{useEffect,useState} from 'react';
import {View,Text,TextInput,ScrollView,StyleSheet} from 'react-native';
import {MotionTouchable} from './Motion';
import {api} from '../utils/api';
import {Colors} from '../utils/colors';
type Currency={code:string;name:string;symbol:string;minor_units:number};
const fallback=['INR','USD','EUR','GBP','JPY','AUD','CAD','CHF','CNY','SGD','AED','BRL','MXN','KRW','THB'].map(code=>({code,name:code,symbol:code,minor_units:['JPY','KRW'].includes(code)?0:2}));
export default function CurrencyPicker({value,onChange,testPrefix='currency'}:{value:string;onChange:(v:string)=>void;testPrefix?:string}){
  const {Colors,styles:st}=useUiStyles(makeStyles);
 const [rows,setRows]=useState<Currency[]>(fallback),[query,setQuery]=useState('');
 useEffect(()=>{api.get('/api/currencies').then(setRows).catch(()=>{});},[]);
 const shown=rows.filter(c=>(c.code+' '+c.name).toLowerCase().includes(query.toLowerCase()));
 return <View style={{gap:8}}><Text style={st.selected}>Selected: {value}</Text><TextInput accessibilityLabel="Find currency" value={query} onChangeText={setQuery} placeholder="Currency code or name" style={st.input}/>
 <ScrollView horizontal showsHorizontalScrollIndicator={false}>{shown.map(c=><MotionTouchable key={c.code} testID={testPrefix+'-'+c.code} accessibilityState={{selected:value===c.code}} onPress={()=>onChange(c.code)} style={[st.chip,value===c.code&&st.active]}><Text style={{color:value===c.code?Colors.textInverse:Colors.textPrimary,fontWeight:'600'}}>{c.code} · {c.name}</Text></MotionTouchable>)}</ScrollView>{!shown.length&&<Text style={{color:Colors.textSecondary}}>No matching currencies.</Text>}</View>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({selected:{fontSize:14,fontWeight:'700',color:Colors.textPrimary},input:{borderWidth:1,borderColor:Colors.border,borderRadius:12,padding:10,backgroundColor:Colors.surface,color:Colors.textPrimary},chip:{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:22,borderWidth:1,borderColor:Colors.border,marginRight:8,backgroundColor:Colors.surface},active:{backgroundColor:Colors.primary,borderColor:Colors.primary}});
