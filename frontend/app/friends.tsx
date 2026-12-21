import {Alert} from '../src/utils/dialog';
import ScreenState from '../src/components/ScreenState';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl, TextInput
} from 'react-native';
import { useRouter, useFocusEffect, useSegments } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { api } from '../src/utils/api';
import { formatCurrency, Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

interface Friend {
  user_id: string;
  name: string;
  email: string;
  balance: number;
  balances: {currency: string; balance: number}[];
  shared_groups: string[];
  private_group_id?: string;
}

export default function FriendsScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const inTab=useSegments().includes('(tabs)' as never);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('Open');
  const [adding,setAdding]=useState(false);
  const router = useRouter();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<{request_id:string; direction:'incoming'|'outgoing'; name:string}[]>([]);
  const [identifier, setIdentifier] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fetchError,setFetchError]=useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchFriends = useCallback(async () => {
    try {
      const [data, pending] = await Promise.all([api.get('/api/friends'), api.get('/api/friends/requests')]);
      setFriends(data);
      setRequests(pending);
      setFetchError(false);
    } catch (e) {
      setFetchError(true);
      console.error('Fetch friends error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchFriends();
    }, [fetchFriends])
  );

  async function sendRequest() {
    if (!identifier.trim() || sending) return;
    setSending(true);
    try {
      await api.post('/api/friends/requests', {identifier: identifier.trim()});
      setIdentifier('');
      await fetchFriends();
    } catch (e: any) { Alert.alert('Could not send request', e.message || 'Please try again'); }
    finally { setSending(false); }
  }
  async function respond(id: string, action: string) {
    if (sending) return;
    setSending(true);
    try {
      await api.post('/api/friends/requests/' + id + '/respond', {action});
      await fetchFriends();
    } catch (e: any) { Alert.alert('Could not update request', e.message || 'Please try again'); }
    finally { setSending(false); }
  }
  const totals: Record<string, {owed:number; owe:number}> = {};
  for (const friend of friends) for (const row of friend.balances || []) {
    const total = totals[row.currency] ||= {owed:0, owe:0};
    total.owed += Math.max(row.balance, 0);
    total.owe += Math.max(-row.balance, 0);
  }

  const settled=friends.filter(f=>!f.balances.length).length;
  const visible=friends.filter(f=>
    [f.name,...f.shared_groups].some(v=>v.toLowerCase().includes(query.trim().toLowerCase())) &&
    (filter==='All' || (filter==='Settled' ? !f.balances.length :
      f.balances.some(b=>filter==='Open'||(filter==='Owed to you'?b.balance>0:b.balance<0)))));
  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={inTab?['top']:['top','bottom']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={inTab?['top']:['top','bottom']}>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchFriends(); }} tintColor={Colors.primary} />
        }
      >
        <View style={styles.header}>
          {!inTab&&<TouchableOpacity testID="back-from-friends" onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>}
          <Text style={[styles.title,{flex:1}]}>Friends</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add a friend" accessibilityState={{expanded:adding}} onPress={()=>setAdding(!adding)} style={{height:46,width:46,alignItems:'center',justifyContent:'center',borderRadius:23,backgroundColor:Colors.primaryLight}}>
            <Feather name={adding?'x':'user-plus'} size={21} color={Colors.primary}/>
          </TouchableOpacity>
        </View>

        {(adding || requests.length>0) && <View style={{backgroundColor: Colors.surface, borderRadius: 12, padding: 14, gap: 10, marginBottom: 16}}>
          <Text style={{fontWeight:'700',fontSize:16,color:Colors.textPrimary}}>Add a friend</Text>
          <TextInput accessibilityLabel="Friend email or phone number" autoCapitalize="none" autoCorrect={false} value={identifier} onChangeText={setIdentifier} placeholder="Registered email or +91 phone" placeholderTextColor={Colors.secondary} style={{borderWidth:1,borderColor:Colors.border,borderRadius:8,padding:12,color:Colors.textPrimary}}/>
          <TouchableOpacity accessibilityRole="button" disabled={sending || !identifier.trim()} onPress={sendRequest} style={{padding:12,borderRadius:8,backgroundColor:Colors.primary,opacity:sending || !identifier.trim() ? 0.5 : 1}}>
            <Text style={{color:Colors.textInverse,fontWeight:'700',textAlign:'center'}}>Send friend request</Text>
          </TouchableOpacity>
          {requests.map(req => <View key={req.request_id} style={{borderTopWidth:1,borderColor:Colors.border,paddingTop:10,gap:8}}>
            <Text style={{color:Colors.textPrimary,fontWeight:'600'}}>{req.name} · {req.direction === 'incoming' ? 'Incoming request' : 'Request sent'}</Text>
            <View style={{flexDirection:'row',gap:20}}>
              {req.direction === 'incoming' && <TouchableOpacity disabled={sending} onPress={() => respond(req.request_id, 'accept')}><Text style={{color:Colors.primary,fontWeight:'700'}}>Accept</Text></TouchableOpacity>}
              <TouchableOpacity disabled={sending} onPress={() => respond(req.request_id, req.direction === 'incoming' ? 'decline' : 'cancel')}><Text style={{color:Colors.danger}}>{req.direction === 'incoming' ? 'Decline' : 'Cancel'}</Text></TouchableOpacity>
            </View>
          </View>)}
        </View>}
        {Object.entries(totals).map(([currency, total]) => <View key={currency} style={styles.summaryRow}>
          <View style={[styles.summaryCard,{borderLeftColor:total.owed>=total.owe?Colors.success:Colors.danger}]}>
            <Text style={styles.summaryLabel}>{total.owed===total.owe?'Net balance':total.owed>total.owe?'Overall, you are owed':'Overall, you owe'} · {currency}</Text>
            <Text style={[styles.summaryAmount,{color:total.owed>=total.owe?Colors.success:Colors.danger}]}>{formatCurrency(total.owed-total.owe,currency)}</Text>
            <Text style={{color:Colors.textSecondary,marginTop:6}}>Owed to you {formatCurrency(total.owed,currency)}  ·  You owe {formatCurrency(total.owe,currency)}</Text>
          </View>
        </View>)}
        {friends.length>0 && <>
          <TextInput accessibilityLabel="Search friends or groups" placeholder="Search friends or groups" placeholderTextColor={Colors.secondary} value={query}
            onChangeText={v=>{setQuery(v);if(v && filter==='Open')setFilter('All');}}
            style={{minHeight:48,paddingHorizontal:14,borderRadius:14,backgroundColor:Colors.surface,color:Colors.textPrimary,borderWidth:1,borderColor:Colors.border}}/>
          <View style={{flexDirection:'row',gap:6,flexWrap:'wrap',marginVertical:12}}>
            {['Open','Owed to you','You owe','All'].map(label=><TouchableOpacity key={label} onPress={()=>setFilter(label)} accessibilityRole="button" accessibilityState={{selected:filter===label}}
              style={{backgroundColor:filter===label?Colors.primary:Colors.surface,minHeight:44,borderRadius:22,paddingHorizontal:10,justifyContent:'center'}}>
              <Text style={{fontWeight:'600',fontSize:13,color:filter===label?Colors.textInverse:Colors.textSecondary}}>{label}</Text>
            </TouchableOpacity>)}
          </View>
          {!visible.length && <Text style={{textAlign:'center',padding:16,color:Colors.textSecondary}}>{filter==='Open'&&!query?'All settled up':'No matching friends'}</Text>}
        </>}
        {/* Friends List */}
        {fetchError&&<ScreenState kind="error" title="Unable to refresh friends" message="Check your connection and retry." actionLabel="Retry" onAction={fetchFriends}/>}
        {friends.length === 0 ? (!fetchError&&
          <ScreenState kind="empty" icon="user-plus" title="No friends yet" message="Send a friend request or join a shared group."/>
        ) : (
          visible.map((friend) => (
            <View key={friend.user_id} testID={`friend-${friend.user_id}`} style={styles.friendCard}>
              <View style={styles.friendAvatar}>
                <Text style={styles.friendAvatarText}>{friend.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.friendInfo}>
                <Text style={styles.friendName}>{friend.name}</Text>
                {!!friend.email && <Text numberOfLines={1} style={styles.friendEmail}>{friend.email}</Text>}
                {friend.private_group_id ? <TouchableOpacity accessibilityRole="button" onPress={() => router.push(('/group/' + friend.private_group_id) as any)}><Text style={{color:Colors.primary,fontWeight:'700',marginVertical:6}}>Private expenses · Open</Text></TouchableOpacity> : null}
                <View style={styles.groupTags}>
                  {friend.shared_groups.slice(0, 2).map((g, i) => (
                    <View key={i} style={styles.groupTag}>
                      <Text style={styles.groupTagText}>{g}</Text>
                    </View>
                  ))}
                  {friend.shared_groups.length > 2 && (
                    <Text style={styles.moreGroups}>+{friend.shared_groups.length - 2}</Text>
                  )}
                </View>
              </View>
              <View style={styles.friendBalanceContainer}>
                {(friend.balances || []).length === 0 ? <Text style={[styles.friendBalance, {color: Colors.secondary}]}>Settled</Text> : friend.balances.map(row => <View key={row.currency}>
                  <Text style={styles.friendBalanceLabel}>{row.balance > 0 ? 'owes you' : 'you owe'}</Text>
                  <Text style={[styles.friendBalance, {color: row.balance > 0 ? Colors.success : Colors.danger}]}>{formatCurrency(row.balance,row.currency)}</Text>
                </View>)}
              </View>
            </View>
          ))
        )}
        {settled>0 && !query && <TouchableOpacity accessibilityRole="button" onPress={()=>setFilter(filter==='Settled'?'Open':'Settled')} style={{minHeight:48,justifyContent:'center',alignItems:'center'}}>
          <Text style={{color:Colors.primary,fontWeight:'700'}}>{filter==='Settled'?'Back to open balances':'View settled friends ('+settled+')'}</Text>
        </TouchableOpacity>}
      </ScrollView>
      <TouchableOpacity accessibilityRole="button" onPress={()=>router.push('/add-expense')} style={{position:'absolute',right:18,bottom:18,backgroundColor:Colors.primary,borderRadius:28,paddingHorizontal:20,minHeight:54,flexDirection:'row',alignItems:'center',gap:8}}>
        <Feather name="plus" size={20} color={Colors.textInverse}/><Text style={{color:Colors.textInverse,fontWeight:'700'}}>Add expense</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 98 },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: Spacing.md, paddingBottom: Spacing.md },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  summaryRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  summaryCard: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, borderLeftWidth: 3, ...Shadows.sm,
  },
  summaryLabel: { fontSize: 13, color: Colors.textSecondary, marginBottom: 4 },
  summaryAmount: { fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  emptyState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  friendCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  friendAvatar: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  friendAvatarText: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  friendEmail: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  groupTags: { flexWrap:'wrap', flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 4 },
  groupTag: { maxWidth:"100%",
    backgroundColor: Colors.surfaceSecondary, paddingHorizontal: 8,
    paddingVertical: 2, borderRadius: 10,
  },
  groupTagText: { fontSize: 11, fontWeight: '600', color: Colors.textSecondary },
  moreGroups: { fontSize: 11, color: Colors.textSecondary, marginLeft: 4 },
  friendBalanceContainer: { maxWidth:'46%',marginLeft:6, alignItems: 'flex-end' },
  friendBalanceLabel: { fontSize: 12, color: Colors.textSecondary },
  friendBalance: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
