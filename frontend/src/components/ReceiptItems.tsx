import {useUiStyles, type Palette} from '../context/AppearanceContext';
import React from 'react';
import {View,Text,TextInput,TouchableOpacity,StyleSheet} from 'react-native';
import {Colors} from '../utils/colors';
import type {ReceiptItem} from '../utils/receiptDraft';
import type {GroupMember} from '../types';
export function minorScale(currency:string){try{return 10**new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits!;}catch{return 100;}}
export function allocateItems(items:ReceiptItem[],currency:string,members:GroupMember[]){
  const scale=minorScale(currency),totals:Record<string,number>={};
  let total=0;
  const lines=items.map(item=>{
    const raw=Number(item.amount),n=Math.round(raw*scale),ids=[...new Set(item.participants)].sort();
    if(!item.name.trim()||!Number.isFinite(raw)||!n||Math.abs(raw*scale-n)>1e-6||!ids.length||ids.some(id=>!members.some(m=>m.user_id===id)))throw new Error('Each item needs a name, valid amount and participants.');
    const abs=Math.abs(n),base=Math.floor(abs/ids.length),rest=abs%ids.length;
    ids.forEach((id,i)=>totals[id]=(totals[id]||0)+Math.sign(n)*(base+(i<rest?1:0)));
    total+=n;return {name:item.name.trim(),amount:n/scale,participants:ids};
  });
  if(total<=0||Object.values(totals).some(n=>n<0))throw new Error('Receipt total and allocated shares must not be negative.');
  return {amount:total/scale,splits:Object.entries(totals).map(([user_id,n])=>({user_id,amount:n/scale})),items:lines};
}
export default function ReceiptItems({items,setItems,members,currency}:{items:ReceiptItem[];setItems:(value:ReceiptItem[])=>void;members:GroupMember[];currency:string}){
  const {Colors,styles:st}=useUiStyles(makeStyles);
  const update=(i:number,v:Partial<ReceiptItem>)=>setItems(items.map((row,j)=>i===j?{...row,...v}:row));
  return <View style={{gap:12}}>
    <Text style={st.help}>Assign each item to the people sharing it. Add tax or tip as an extra line; enter a negative discount line. The item total must match the bill.</Text>
    {items.map((item,i)=><View key={i} style={st.card}>
      <TextInput accessibilityLabel={'Item '+(i+1)+' name'} style={st.input} placeholder="Item name" value={item.name} onChangeText={name=>update(i,{name})}/>
      <TextInput accessibilityLabel={'Item '+(i+1)+' amount'} style={st.input} placeholder={currency+' amount'} keyboardType="numbers-and-punctuation" value={item.amount} onChangeText={amount=>update(i,{amount})}/>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{members.map(m=><TouchableOpacity key={m.user_id} accessibilityRole="checkbox" accessibilityState={{checked:item.participants.includes(m.user_id)}} onPress={()=>update(i,{participants:item.participants.includes(m.user_id)?item.participants.filter(x=>x!==m.user_id):[...item.participants,m.user_id]})} style={[st.chip,item.participants.includes(m.user_id)&&{backgroundColor:Colors.primaryLight}]}><Text style={{color:Colors.textPrimary}}>{item.participants.includes(m.user_id)?'✓ ':''}{m.name}</Text></TouchableOpacity>)}</View>
      <TouchableOpacity onPress={()=>setItems(items.filter((_,j)=>i!==j))}><Text style={{color:Colors.danger}}>Remove item</Text></TouchableOpacity>
    </View>)}
    <TouchableOpacity onPress={()=>setItems([...items,{name:'',amount:'',participants:members.map(m=>m.user_id)}])}><Text style={st.link}>+ Add item, tax, tip or discount</Text></TouchableOpacity>
  </View>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({card:{padding:12,gap:8,borderRadius:12,backgroundColor:Colors.surface,borderWidth:1,borderColor:Colors.border},input:{padding:10,borderWidth:1,borderColor:Colors.border,borderRadius:8,color:Colors.textPrimary},chip:{padding:8,borderRadius:10,borderWidth:1,borderColor:Colors.border},help:{color:Colors.textSecondary,lineHeight:21},link:{color:Colors.primaryDark,fontWeight:'700',paddingVertical:10}});
