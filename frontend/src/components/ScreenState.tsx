import React from 'react';
import {ActivityIndicator,Text,View,StyleSheet} from 'react-native';
import {Feather} from '@expo/vector-icons';
import {useUiStyles,type Palette} from '../context/AppearanceContext';
import {MotionTouchable} from './Motion';

type Props={kind:'loading'|'empty'|'error';title:string;message?:string;actionLabel?:string;actionTestID?:string;onAction?:()=>void;icon?:React.ComponentProps<typeof Feather>['name']};
export default function ScreenState({kind,title,message,actionLabel,actionTestID,onAction,icon}:Props){
  const {Colors,styles}=useUiStyles(makeStyles);
  return <View style={styles.card} accessible={!onAction} accessibilityLiveRegion="polite">
    {kind==='loading'?<ActivityIndicator color={Colors.primary} size="small"/>:<View style={[styles.icon,{backgroundColor:kind==='error'?Colors.dangerLight:Colors.primaryLight}]}><Feather name={icon||(kind==='error'?'alert-circle':'inbox')} size={24} color={kind==='error'?Colors.danger:Colors.primary}/></View>}
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {!!message&&<Text style={styles.message}>{message}</Text>}
    {!!onAction&&!!actionLabel&&<MotionTouchable testID={actionTestID} onPress={onAction} style={styles.action} accessibilityLabel={actionLabel}><Text style={styles.actionText}>{actionLabel}</Text></MotionTouchable>}
  </View>;
}
const makeStyles=(Colors:Palette)=>StyleSheet.create({
  card:{alignItems:'center',alignSelf:'stretch',padding:20,marginVertical:8,gap:8,borderRadius:16,borderWidth:1,borderColor:Colors.border,backgroundColor:Colors.surface},
  icon:{width:48,height:48,borderRadius:16,alignItems:'center',justifyContent:'center'},
  title:{fontSize:17,fontWeight:'700',color:Colors.textPrimary,textAlign:'center'},
  message:{fontSize:14,lineHeight:21,color:Colors.textSecondary,textAlign:'center'},
  action:{minHeight:44,paddingHorizontal:18,marginTop:4,alignItems:'center',justifyContent:'center',borderRadius:12,backgroundColor:Colors.primary},
  actionText:{fontSize:14,fontWeight:'700',color:Colors.textInverse}
});
