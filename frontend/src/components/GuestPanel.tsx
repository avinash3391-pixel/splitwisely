import React, {useState} from 'react';
import {Platform, Share, Text, TextInput, View} from 'react-native';
import {Feather} from '@expo/vector-icons';
import {MotionTouchable as Button} from './Motion';
import {useAppearance} from '../context/AppearanceContext';
import {Group, GroupMember} from '../types';
import {api} from '../utils/api';
import {inviteUrl} from '../utils/invites';

export default function GuestPanel({group, refresh}: {group:Group; refresh:()=>Promise<void>}) {
  const {Colors:c}=useAppearance();
  const [open,setOpen]=useState(false);
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const guests=group.members.filter(m=>m.guest);
  const base='/api/groups/'+group.group_id;
  async function run(member?:GroupMember) {
    if(busy) return;
    setBusy(true);
    setMessage('');
    try {
      if(member) {
        const {invite_code}=await api.post(base+'/invite-link?guest_id='+member.user_id,{});
        const url=inviteUrl(invite_code);
        if(Platform.OS==='web') {
          try {
            await navigator.clipboard.writeText(url);
            setMessage('Private link copied. Send only to '+member.name+'.');
          } catch { setMessage('Share privately with '+member.name+' only. '+url); }
        } else await Share.share({message:'Join '+group.name+' as '+member.name+' and claim your share. '+url});
      } else {
        await api.post(base+'/guests',{name:name.trim()});
        setName('');
        await refresh();
      }
    } catch(e:any) {setMessage(e.message || 'Please try again.');}
    finally {setBusy(false);}
  }
  return <View style={{marginBottom:12}}>
    <Button testID="guest-toggle" accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)}
      style={{minHeight:46,flexDirection:'row',alignItems:'center',gap:8}}>
      <Feather name="user-plus" size={18} color={c.primary}/>
      <Text style={{color:c.primary,fontWeight:'700',flex:1}}>Add by name{guests.length?' · '+guests.length+' pending':''}</Text>
      <Feather name={open?'chevron-up':'chevron-down'} size={18} color={c.primary}/>
    </Button>
    {open && <View style={{backgroundColor:c.surface,borderRadius:16,padding:16,gap:10}}>
      <Text style={{color:c.textSecondary,lineHeight:21}}>Split expenses before friends sign up. A private link transfers the guest’s balance to whoever uses it first.</Text>
      <View style={{flexDirection:'row',gap:10}}>
        <TextInput testID="guest-name" accessibilityLabel="Guest name" placeholder="Guest name" placeholderTextColor={c.secondary} value={name}
          maxLength={60} onChangeText={setName} style={{minHeight:48,flex:1,padding:10,borderWidth:1,borderColor:c.border,borderRadius:12,color:c.textPrimary}}/>
        <Button accessibilityRole="button" testID="guest-add" disabled={!name.trim()||busy} onPress={()=>run()}
          style={{justifyContent:'center',paddingHorizontal:16,backgroundColor:c.primary,borderRadius:12,opacity:name.trim()?1:0.55}}>
          <Text style={{fontWeight:'700',color:c.textInverse}}>Add</Text>
        </Button>
      </View>
      {guests.map(m=><View key={m.user_id} style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Text style={{flex:1,color:c.textPrimary}}>{m.name}</Text>
        <Button accessibilityRole="button" disabled={busy} onPress={()=>run(m)} style={{minHeight:46,justifyContent:'center'}}>
          <Text style={{color:c.primary,fontWeight:'700'}}>Private invite</Text>
        </Button>
      </View>)}
      {!!message && <Text selectable accessibilityLiveRegion="polite" style={{color:c.textPrimary}}>{message}</Text>}
    </View>}
  </View>;
}
