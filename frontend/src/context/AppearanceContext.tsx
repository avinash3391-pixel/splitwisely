import React,{createContext,useContext,useEffect,useMemo,useState} from 'react';
import {Platform,useColorScheme} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Colors as LightColors} from '../utils/colors';

export type Palette=typeof LightColors;
export type AppearancePreference='system'|'light'|'dark';
const DarkColors:Palette={
  ...LightColors,background:'#101915',surface:'#192620',surfaceSecondary:'#26372F',
  primary:'#79D7B7',primaryDark:'#79D7B7',primaryLight:'#24483B',
  secondary:'#B3C6BC',textPrimary:'#EDF5F0',textSecondary:'#B3C6BC',textTertiary:'#91A69B',
  textInverse:'#10271F',border:'#35473E',success:'#79D7B7',successLight:'#24483B',
  danger:'#FF9B94',dangerLight:'#452C2C',warning:'#FFD08A',warningLight:'#443825',
  positive:'#79D7B7',negative:'#FF9B94',coral:'#FF9B94',purple:'#D6A9FF',
};
const KEY='splitwisely.appearance.v1';
const Context=createContext({Colors:LightColors,dark:false,preference:'system' as AppearancePreference,setPreference:(_v:AppearancePreference)=>{}});
export function AppearanceProvider({children}:{children:React.ReactNode}){
  const scheme=useColorScheme();
  // Hydrate static HTML with its original palette before applying the browser preference.
  const [ready,setReady]=useState(Platform.OS!=='web');

  const [preference,setValue]=useState<AppearancePreference>('system');
  useEffect(()=>{let live=true;AsyncStorage.getItem(KEY).then(v=>{if(live&&(v==='system'||v==='light'||v==='dark'))setValue(v);}).catch(()=>{}).finally(()=>{if(live)setReady(true);});return()=>{live=false;};},[]);
  const dark=ready && (preference==='dark'||(preference==='system'&&scheme==='dark'));
  const value=useMemo(()=>({Colors:dark?DarkColors:LightColors,dark,preference,setPreference:(v:AppearancePreference)=>{setValue(v);void AsyncStorage.setItem(KEY,v).catch(()=>{});}}),[dark,preference]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useAppearance=()=>useContext(Context);
export function useUiStyles<T>(factory:(palette:Palette)=>T){
  const {Colors}=useAppearance();
  return {Colors,styles:useMemo(()=>factory(Colors),[Colors,factory])};
}
