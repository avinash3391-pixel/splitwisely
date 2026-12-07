import ScreenState from '../src/components/ScreenState';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl, TextInput, Alert
} from 'react-native';
import { useRouter, useFocusEffect, useSegments } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows } from '../src/utils/colors';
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
  const { user } = useAuth();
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
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchFriends(); }} tintColor={Colors.primary} />
        }
      >
        <View style={styles.header}>
          {!inTab&&<TouchableOpacity testID="back-from-friends" onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>}
          <Text style={styles.title}>Friends</Text>
        </View>

        <View style={{backgroundColor: Colors.surface, borderRadius: 12, padding: 14, gap: 10, marginBottom: 16}}>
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
        </View>
        {Object.entries(totals).map(([currency, total]) => <View key={currency} style={styles.summaryRow}>
          <View style={[styles.summaryCard, {borderLeftColor: Colors.success}]}><Text style={styles.summaryLabel}>Owed to you · {currency}</Text><Text style={[styles.summaryAmount, {color: Colors.success}]}>{currency} {total.owed.toFixed(2)}</Text></View>
          <View style={[styles.summaryCard, {borderLeftColor: Colors.danger}]}><Text style={styles.summaryLabel}>You owe · {currency}</Text><Text style={[styles.summaryAmount, {color: Colors.danger}]}>{currency} {total.owe.toFixed(2)}</Text></View>
        </View>)}
        {/* Friends List */}
        {fetchError&&<ScreenState kind="error" title="Unable to refresh friends" message="Check your connection and retry." actionLabel="Retry" onAction={fetchFriends}/>}
        {friends.length === 0 ? (!fetchError&&
          <ScreenState kind="empty" icon="user-plus" title="No friends yet" message="Send a friend request or join a shared group."/>
        ) : (
          friends.map((friend) => (
            <View key={friend.user_id} testID={`friend-${friend.user_id}`} style={styles.friendCard}>
              <View style={styles.friendAvatar}>
                <Text style={styles.friendAvatarText}>{friend.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.friendInfo}>
                <Text style={styles.friendName}>{friend.name}</Text>
                <Text style={styles.friendEmail}>{friend.email}</Text>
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
                  <Text style={[styles.friendBalance, {color: row.balance > 0 ? Colors.success : Colors.danger}]}>{row.currency} {Math.abs(row.balance).toFixed(2)}</Text>
                </View>)}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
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
  groupTags: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 4 },
  groupTag: {
    backgroundColor: Colors.surfaceSecondary, paddingHorizontal: 8,
    paddingVertical: 2, borderRadius: 10,
  },
  groupTagText: { fontSize: 11, fontWeight: '600', color: Colors.textSecondary },
  moreGroups: { fontSize: 11, color: Colors.textSecondary, marginLeft: 4 },
  friendBalanceContainer: { alignItems: 'flex-end' },
  friendBalanceLabel: { fontSize: 12, color: Colors.textSecondary },
  friendBalance: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
