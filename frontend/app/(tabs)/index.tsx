import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {MotionTouchable as TouchableOpacity,Reveal,Skeleton} from '../../src/components/Motion';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows, getAvatarColor, getInitials, getCurrencySymbol } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserBalance, Activity } from '../../src/types';

export default function DashboardScreen() {
  const { user, offline } = useAuth();
  const router = useRouter();
  const [balance, setBalance] = useState<UserBalance | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState('');
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [balanceData, activityData] = await Promise.all([
        api.get('/api/user/balance'),
        api.get('/api/activities'),
      ]);
      setBalance(balanceData);
      setActivities(activityData.slice(0, 10));
    } catch (e) {
      console.error('Dashboard fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const formatAmount = (amount: number) => {
    return Math.abs(amount).toFixed(2);
  };

  // Get currency symbol from user's default currency
  const currencyRows = balance?.by_currency || [];
  const activeBalance = currencyRows.find(row => row.currency === selectedCurrency) || currencyRows.find(row => row.currency === balance?.currency) || currencyRows[0] || balance;
  const currencySymbol = (activeBalance?.currency || user?.default_currency || 'USD') + ' ';

  const getTimeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{padding:24,gap:16}} accessibilityLabel="Loading dashboard"><Skeleton style={{height:44,width:'65%'}}/><Skeleton style={{height:180}}/><View style={{flexDirection:'row',gap:10}}>{[1,2,3].map(i=><Skeleton key={i} style={{flex:1,height:100}}/>)}</View>{[1,2,3].map(i=><Skeleton key={i} style={{height:64}}/>)}</View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{flex:1}}>
            <Text style={styles.greeting}>Hello,</Text>
            <Text style={styles.userName}>{user?.name || 'there'}</Text>
          </View>
          <TouchableOpacity
            testID="search-btn"
            style={styles.scanBtn}
            onPress={() => router.push('/search')}
            activeOpacity={0.7}
          >
            <Feather name="search" size={22} color={Colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            testID="receipt-scanner-btn"
            style={[styles.scanBtn, { marginLeft: 8 }]}
            onPress={() => router.push('/receipt-scanner')}
            activeOpacity={0.7}
          >
            <Feather name="camera" size={22} color={Colors.primary} />
          </TouchableOpacity>
        </View>

        {currencyRows.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 12}}>
          {currencyRows.map(row => <TouchableOpacity key={row.currency} accessibilityRole="button" accessibilityState={{selected: activeBalance?.currency === row.currency}} onPress={() => setSelectedCurrency(row.currency)} style={{padding: 10, marginRight: 8, borderRadius: 8, backgroundColor: activeBalance?.currency === row.currency ? Colors.primaryLight : Colors.background}}><Text style={{color: Colors.textPrimary, fontWeight: '600'}}>{row.currency}</Text></TouchableOpacity>)}
        </ScrollView>}
        {offline&&<View style={{padding:12,backgroundColor:Colors.warningLight,borderRadius:10,marginBottom:12}}><Text style={{color:Colors.textPrimary,fontWeight:'600'}}>Offline · balances may be out of date. New expenses will sync later.</Text></View>}
        {/* Balance Card */}
        <Reveal style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>OVERALL BALANCE · {activeBalance?.currency || user?.default_currency || 'USD'}</Text>
          <Text style={styles.balanceAmount}>
            {!activeBalance?'Unavailable':((activeBalance.net_balance||0)>=0?'+':'-')+currencySymbol+formatAmount(activeBalance.net_balance||0)}
          </Text>
          <View style={styles.balanceRow}>
            <View style={styles.balanceItem}>
              <View style={[styles.balanceDot, { backgroundColor: '#FFFFFF' }]} />
              <View>
                <Text style={styles.balanceItemLabel}>You are owed</Text>
                <Text style={styles.balanceItemAmount}>
                  {activeBalance?currencySymbol+formatAmount(activeBalance.total_owed||0):'—'}
                </Text>
              </View>
            </View>
            <View style={styles.balanceItem}>
              <View style={[styles.balanceDot, { backgroundColor: Colors.coral }]} />
              <View>
                <Text style={styles.balanceItemLabel}>You owe</Text>
                <Text style={styles.balanceItemAmount}>
                  {activeBalance?currencySymbol+formatAmount(activeBalance.total_owe||0):'—'}
                </Text>
              </View>
            </View>
          </View>
        </Reveal>

        <TouchableOpacity onPress={()=>router.push('/outbox' as any)} style={{padding:12,marginBottom:12,backgroundColor:Colors.surface,borderRadius:12}}><Text style={{color:Colors.primaryDark,fontWeight:'600'}}>Pending offline expenses & sync</Text></TouchableOpacity>
        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity
            haptic testID="quick-add-expense-btn"
            style={styles.quickActionBtn}
            onPress={() => router.push('/add-expense')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: Colors.primaryLight }]}>
              <Feather name="plus" size={22} color={Colors.primary} />
            </View>
            <Text style={styles.quickActionText}>Add Expense</Text>
          </TouchableOpacity>

          <TouchableOpacity
            haptic testID="quick-settle-up-btn"
            style={styles.quickActionBtn}
            onPress={() => router.push('/settle-up')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#FFF0F0' }]}>
              <Feather name="check-circle" size={22} color={Colors.coral} />
            </View>
            <Text style={styles.quickActionText}>Settle Up</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="quick-analytics-btn"
            style={styles.quickActionBtn}
            onPress={() => router.push('/analytics')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#F3E8FF' }]}>
              <Feather name="pie-chart" size={22} color={Colors.purple} />
            </View>
            <Text style={styles.quickActionText}>Analytics</Text>
          </TouchableOpacity>
        </View>

        {/* Friends & Groups Row */}
        <View style={styles.quickActionsSecondary}>
          <TouchableOpacity
            testID="quick-friends-btn"
            style={styles.quickActionBtnSmall}
            onPress={() => router.push('/friends')}
            activeOpacity={0.7}
          >
            <Feather name="heart" size={18} color={Colors.primary} />
            <Text style={styles.quickActionSmallText}>Friends</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="quick-new-group-btn"
            style={styles.quickActionBtnSmall}
            onPress={() => router.push('/(tabs)/groups')}
            activeOpacity={0.7}
          >
            <Feather name="users" size={18} color={Colors.primary} />
            <Text style={styles.quickActionSmallText}>Groups</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="quick-receipt-btn"
            style={styles.quickActionBtnSmall}
            onPress={() => router.push('/receipt-scanner')}
            activeOpacity={0.7}
          >
            <Feather name="camera" size={18} color={Colors.primary} />
            <Text style={styles.quickActionSmallText}>Scan</Text>
          </TouchableOpacity>
        </View>

        {/* People Balances */}
        {activeBalance?.by_person && activeBalance.by_person.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>BALANCES BY PERSON</Text>
            {activeBalance.by_person.map((person, index) => {
              const avatarColor = getAvatarColor(person.name + index);
              return (
                <View key={index} style={styles.personRow}>
                  <View style={[styles.personAvatar, { backgroundColor: avatarColor }]}>
                    <Text style={styles.personAvatarText}>
                      {getInitials(person.name)}
                    </Text>
                  </View>
                  <Text style={styles.personName}>{person.name}</Text>
                  <Text style={[
                    styles.personAmount,
                    { color: person.amount >= 0 ? Colors.positive : Colors.negative }
                  ]}>
                    {person.amount >= 0 ? '+' : '-'}{currencySymbol}{formatAmount(person.amount)}
                  </Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Recent Activity */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>
          {activities.length === 0 ? (
            <View style={styles.emptyState}>
              <Feather name="inbox" size={40} color={Colors.border} />
              <Text style={styles.emptyText}>No activity yet</Text>
              <Text style={styles.emptySubtext}>Create a group and add expenses to get started</Text>
            </View>
          ) : (
            activities.map((activity) => (
              <View key={activity.activity_id} style={styles.activityRow}>
                <View style={styles.activityIconContainer}>
                  <Feather
                    name={
                      activity.type === 'expense_added' ? 'plus-circle' :
                      activity.type === 'settlement' ? 'check-circle' :
                      activity.type === 'group_created' ? 'users' : 'edit'
                    }
                    size={18}
                    color={Colors.secondary}
                  />
                </View>
                <View style={styles.activityContent}>
                  <Text style={styles.activityText} numberOfLines={2}>{activity.description}</Text>
                  <Text style={styles.activityTime}>{getTimeAgo(activity.created_at)}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: Spacing.lg, paddingBottom: 100 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: Spacing.md, paddingBottom: Spacing.lg,
  },
  greeting: { fontSize: 16, color: Colors.textSecondary },
  userName: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  scanBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.surface, justifyContent: 'center', alignItems: 'center',
    ...Shadows.sm,
  },
  balanceCard: {
    backgroundColor: Colors.primaryDark, borderRadius: 26,
    padding: Spacing.lg, marginBottom: Spacing.lg, ...Shadows.md,
  },
  balanceLabel: {
    fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.8)',
    letterSpacing: 1, marginBottom: Spacing.sm,
  },
  balanceAmount: {
    fontSize: 40, fontWeight: '800', letterSpacing: -1.5, color: Colors.textInverse,
    fontVariant: ['tabular-nums'], marginBottom: Spacing.md,
  },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  balanceItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  balanceDot: { width: 10, height: 10, borderRadius: 5 },
  balanceItemLabel: { fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  balanceItemAmount: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'], color: Colors.textInverse },
  quickActions: {
    flexDirection: 'row', justifyContent: 'space-between',
    marginBottom: Spacing.lg, gap: Spacing.sm,
  },
  quickActionBtn: {
    flex: 1, alignItems: 'center', backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md, padding: Spacing.md, ...Shadows.sm,
  },
  quickActionIcon: {
    width: 48, height: 48, borderRadius: 24,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.sm,
  },
  quickActionText: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  quickActionsSecondary: {
    flexDirection: 'row', justifyContent: 'space-between',
    marginBottom: Spacing.lg, gap: Spacing.sm,
  },
  quickActionBtnSmall: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.xs, backgroundColor: Colors.surface,
    borderRadius: BorderRadius.pill, paddingVertical: Spacing.sm,
    borderWidth: 1, borderColor: Colors.border,
  },
  quickActionSmallText: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  section: { marginBottom: Spacing.lg },
  sectionTitle: {
    fontSize: 12, fontWeight: '700', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  personRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  personAvatar: {
    width: 44, height: 44, borderRadius: 22,
    justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  personAvatarText: { fontSize: 15, fontWeight: '700', color: Colors.textInverse },
  personName: { flex: 1, fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  personAmount: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  emptyState: { alignItems: 'center', paddingVertical: Spacing.xxl },
  emptyText: { fontSize: 17, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  activityRow: {
    flexDirection: 'row', 
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  activityIconContainer: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.primaryLight, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  activityContent: { flex: 1 },
  activityText: { fontSize: 15, color: Colors.textPrimary, lineHeight: 20 },
  activityTime: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
});
