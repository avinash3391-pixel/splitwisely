import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserBalance, Activity } from '../../src/types';

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [balance, setBalance] = useState<UserBalance | null>(null);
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
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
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
          <View>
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

        {/* Balance Card */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>OVERALL BALANCE</Text>
          <Text style={[
            styles.balanceAmount,
            { color: (balance?.net_balance || 0) >= 0 ? Colors.success : Colors.danger }
          ]}>
            {(balance?.net_balance || 0) >= 0 ? '+' : '-'}${formatAmount(balance?.net_balance || 0)}
          </Text>
          <View style={styles.balanceRow}>
            <View style={styles.balanceItem}>
              <View style={[styles.balanceDot, { backgroundColor: Colors.success }]} />
              <View>
                <Text style={styles.balanceItemLabel}>You are owed</Text>
                <Text style={[styles.balanceItemAmount, { color: Colors.success }]}>
                  ${formatAmount(balance?.total_owed || 0)}
                </Text>
              </View>
            </View>
            <View style={styles.balanceItem}>
              <View style={[styles.balanceDot, { backgroundColor: Colors.danger }]} />
              <View>
                <Text style={styles.balanceItemLabel}>You owe</Text>
                <Text style={[styles.balanceItemAmount, { color: Colors.danger }]}>
                  ${formatAmount(balance?.total_owe || 0)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity
            testID="quick-add-expense-btn"
            style={styles.quickActionBtn}
            onPress={() => router.push('/add-expense')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: Colors.successLight }]}>
              <Feather name="plus" size={22} color={Colors.success} />
            </View>
            <Text style={styles.quickActionText}>Add Expense</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="quick-settle-up-btn"
            style={styles.quickActionBtn}
            onPress={() => router.push('/settle-up')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: Colors.dangerLight }]}>
              <Feather name="check-circle" size={22} color={Colors.danger} />
            </View>
            <Text style={styles.quickActionText}>Settle Up</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="quick-analytics-btn"
            style={styles.quickActionBtn}
            onPress={() => router.push('/analytics')}
            activeOpacity={0.7}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#EDE8F5' }]}>
              <Feather name="bar-chart-2" size={22} color="#6B4C9A" />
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
        {balance?.by_person && balance.by_person.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>BALANCES BY PERSON</Text>
            {balance.by_person.map((person, index) => (
              <View key={index} style={styles.personRow}>
                <View style={styles.personAvatar}>
                  <Text style={styles.personAvatarText}>
                    {person.name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.personName}>{person.name}</Text>
                <Text style={[
                  styles.personAmount,
                  { color: person.amount >= 0 ? Colors.success : Colors.danger }
                ]}>
                  {person.amount >= 0 ? '+' : '-'}${formatAmount(person.amount)}
                </Text>
              </View>
            ))}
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
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: Colors.surface, justifyContent: 'center', alignItems: 'center',
    ...Shadows.sm,
  },
  balanceCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.lg,
    padding: Spacing.lg, marginBottom: Spacing.lg, ...Shadows.md,
  },
  balanceLabel: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.sm,
  },
  balanceAmount: {
    fontSize: 48, fontWeight: '800', letterSpacing: -1.5,
    fontVariant: ['tabular-nums'], marginBottom: Spacing.md,
  },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  balanceItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  balanceDot: { width: 8, height: 8, borderRadius: 4 },
  balanceItemLabel: { fontSize: 13, color: Colors.textSecondary },
  balanceItemAmount: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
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
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  personRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  personAvatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  personAvatarText: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  personName: { flex: 1, fontSize: 16, fontWeight: '500', color: Colors.textPrimary },
  personAmount: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  emptyState: { alignItems: 'center', paddingVertical: Spacing.xxl },
  emptyText: { fontSize: 17, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  activityRow: {
    flexDirection: 'row', paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  activityIconContainer: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  activityContent: { flex: 1 },
  activityText: { fontSize: 15, color: Colors.textPrimary, lineHeight: 20 },
  activityTime: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
});
