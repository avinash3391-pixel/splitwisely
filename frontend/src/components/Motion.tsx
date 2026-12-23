import React,{useEffect,useState} from 'react';
import {AccessibilityInfo,Animated,Platform,TouchableOpacity,StyleSheet,ViewStyle,StyleProp,TouchableOpacityProps} from 'react-native';
import * as Haptics from 'expo-haptics';
import {useAppearance} from '../context/AppearanceContext';

export function useReducedMotion(){
  const [reduced,setReduced]=useState(true);
  useEffect(()=>{
    let mounted=true;
    if(Platform.OS==='web'&&typeof window!=='undefined'&&window.matchMedia){
      const media=window.matchMedia('(prefers-reduced-motion: reduce)');
      queueMicrotask(()=>{if(mounted)setReduced(media.matches);});
      const change=()=>setReduced(media.matches);media.addEventListener?.('change',change);
      return()=>{mounted=false;media.removeEventListener?.('change',change);};
    }
    AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(mounted)setReduced(v);}).catch(()=>{});
    const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);
    return()=>{mounted=false;sub.remove();};
  },[]);
  return reduced;
}
const AnimatedTouchable=Animated.createAnimatedComponent(TouchableOpacity);
export function MotionTouchable({style,onPressIn,onPressOut,onPress,disabled,haptic=false,...props}:TouchableOpacityProps&{haptic?:boolean}){
  const reduced=useReducedMotion();
  const [scale]=useState(()=>new Animated.Value(1));
  useEffect(()=>{if(reduced){scale.stopAnimation();scale.setValue(1);}},[reduced,scale]);
  const move=(to:number)=>{if(!reduced)Animated.spring(scale,{toValue:to,speed:35,bounciness:0,useNativeDriver:Platform.OS!=='web'}).start();};
  return <AnimatedTouchable {...props} disabled={disabled} accessibilityRole={props.accessibilityRole||'button'} style={[style,{transform:[{scale}]}]} onPressIn={e=>{move(.975);onPressIn?.(e);}} onPressOut={e=>{move(1);onPressOut?.(e);}} onPress={e=>{if(haptic&&Platform.OS!=='web'&&!reduced)void Haptics.selectionAsync().catch(()=>{});onPress?.(e);}}/>;
}
export function Reveal({children,style,delay=0}:{children:React.ReactNode;style?:StyleProp<ViewStyle>;delay?:number}){
  const reduced=useReducedMotion();
  const [value]=useState(()=>new Animated.Value(1));
  useEffect(()=>{if(reduced){value.setValue(1);return;}value.setValue(0);const animation=Animated.timing(value,{toValue:1,duration:220,delay,useNativeDriver:Platform.OS!=='web'});animation.start();return()=>animation.stop();},[reduced,delay,value]);
  return <Animated.View style={[style,{opacity:value,transform:[{translateY:value.interpolate({inputRange:[0,1],outputRange:[8,0]})}]}]}>{children}</Animated.View>;
}
export function Skeleton({style}:{style?:StyleProp<ViewStyle>}){
  const {Colors}=useAppearance();
  const reduced=useReducedMotion();
  const [value]=useState(()=>new Animated.Value(1));
  useEffect(()=>{if(reduced){value.setValue(1);return;}const animation=Animated.loop(Animated.sequence([Animated.timing(value,{toValue:.5,duration:650,useNativeDriver:Platform.OS!=='web'}),Animated.timing(value,{toValue:1,duration:650,useNativeDriver:Platform.OS!=='web'})]));animation.start();return()=>{animation.stop();value.setValue(1);};},[reduced,value]);
  return <Animated.View accessible={false} importantForAccessibility="no" style={[styles.skeleton,{backgroundColor:Colors.surfaceSecondary},style,{opacity:value}]}/>;
}
const styles=StyleSheet.create({skeleton:{backgroundColor:'#E2EAE6',borderRadius:14}});
