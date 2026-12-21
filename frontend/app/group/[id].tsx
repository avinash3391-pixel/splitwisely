import {Alert} from '../../src/utils/dialog';
import GuestPanel from '../../src/components/GuestPanel';
import ScreenState from '../../src/components/ScreenState';
import {useUiStyles, type Palette} from '../../src/context/AppearanceContext';
import {MotionTouchable as TouchableOpacity} from '../../src/components/Motion';
import React, { useState, useCallback } from 'react';
import {
  View, Text,  StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl, Share, Platform
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import { inviteUrl } from '../../src/utils/invites';
import { Spacing, BorderRadius, Shadows } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Group, Expense } from '../../src/types';

const CATEGORY_ICONS: Record<string, string> = {
  'Food & Drink': 'coffee', 'Groceries': 'shopping-cart', 'Transportation': 'truck',
  'Entertainment': 'film', 'Shopping': 'shopping-bag', 'Utilities': 'zap',
  'Rent': 'home', 'Travel': 'map-pin', 'Healthcare': 'heart',
  'Education': 'book', 'Personal': 'user', 'Sports': 'activity',
  'Gifts': 'gift', 'Business': 'briefcase', 'Others': 'more-horizontal',
};

export default function GroupDetailScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [group, setGroup] = useState<Group | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'expenses' | 'balances'>('expenses');
  const [exporting, setExporting] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);

  const exportGroupSummary = async () => {
    setExporting(true);
    try {
      const summary = await api.get(`/api/groups/${id}/export?format=json`);
      
      let shareText = summary.group_name + ' - Expense Summary\n';
      shareText += summary.total_expenses + ' expenses\n';
      for (const row of summary.by_currency || []) {
        shareText += '\n' + row.currency + ' total: ' + row.total_amount.toFixed(2) + '\n';
        for (const cat of row.category_breakdown) shareText += cat.category + ': ' + row.currency + ' ' + cat.total.toFixed(2) + '\n';
        for (const bal of row.current_balances) shareText += bal.name + ': ' + row.currency + ' ' + bal.balance.toFixed(2) + '\n';
        for (const debt of row.settlements_needed) shareText += debt.from + ' owes ' + debt.to + ': ' + row.currency + ' ' + debt.amount.toFixed(2) + '\n';
      }
      if (Platform.OS === 'web') {
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(shareText);
          Alert.alert('Copied!', 'Summary copied to clipboard');
        }
      } else {
        await Share.share({ message: shareText, title: `${summary.group_name} Summary` });
      }
    } catch {
      Alert.alert('Error', 'Failed to export summary');
    } finally {
      setExporting(false);
    }
  };

  const shareInviteLink = async () => {
    try {
      const result = await api.post(`/api/groups/${id}/invite-link`, {});
      const message = `Join my group "${result.group_name}" on Splitwisely! Open ${inviteUrl(result.invite_code)} or enter code ${result.invite_code}`;
      if (Platform.OS === 'web') {
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(message);
          Alert.alert('Copied!', 'Invite link copied to clipboard');
        } else {
          Alert.alert('Invite link', inviteUrl(result.invite_code));
        }
      } else {
        await Share.share({ message });
      }
    } catch {
      Alert.alert('Error', 'Failed to create invite link');
    }
  };

  const fetchData = useCallback(async () => {
    try {
      const [groupData, expenseData] = await Promise.all([
        api.get(`/api/groups/${id}`),
        api.get(`/api/expenses?group_id=${id}`),
      ]);
      setGroup(groupData);
      setExpenses(expenseData);
    } catch (e) {
      console.error('Group detail fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const getMemberName = (userId: string) => {
    if (!group) return 'Unknown';
    const member = group.members.find(m => m.user_id === userId);
    return member ? (member.user_id === user?.user_id ? 'You' : member.name) : 'Unknown';
  };

  const deleteExpense = (expenseId: string) => {
    Alert.alert('Delete Expense', 'You can restore it from transaction history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/expenses/${expenseId}`);
            fetchData();
          } catch {
            Alert.alert('Error', 'Failed to delete');
          }
        }
      }
    ]);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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

  if (!group) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ScreenState kind="error" title="Group unavailable" message="The item may be unavailable or your connection may have failed." actionLabel="Retry" onAction={fetchData}/><TouchableOpacity accessibilityRole="button" onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)/groups')} style={{padding:14}}><Text style={{color:Colors.primary,fontWeight:'600'}}>Go back</Text></TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top','bottom']}>
      <ScrollView
        style={{flex:1}}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); fetchData(); }}
            tintColor={Colors.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity testID="back-btn" onPress={() => router.canGoBack()?router.back():router.replace('/(tabs)/groups')} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            <Text style={styles.groupName}>{group.name}</Text>
            <Text style={styles.memberCount}>
              {group.members.length} member{group.members.length !== 1 ? 's' : ''}
            </Text>
          </View>
          <TouchableOpacity 
            testID="export-btn" 
            onPress={exportGroupSummary} 
            style={styles.headerBtn}
            disabled={exporting}
          >
            {exporting ? (
              <ActivityIndicator size="small" color={Colors.primary} />
            ) : (
              <Feather name="download" size={22} color={Colors.primary} />
            )}
          </TouchableOpacity>
        </View>

        {/* Members */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.membersRow}>
          {group.members.map((member) => (
            <View key={member.user_id} style={styles.memberChip}>
              <View style={styles.memberAvatar}>
                <Text style={styles.memberAvatarText}>{member.name.charAt(0).toUpperCase()}</Text>
              </View>
              <Text style={styles.memberName} numberOfLines={1}>
                {member.user_id === user?.user_id ? 'You' : member.name}
              </Text>
            </View>
          ))}
        </ScrollView>

        {group.kind !== "friend" && !group.archived && group.created_by === user?.user_id && <GuestPanel key={group.group_id} group={group} refresh={fetchData}/>}
        {/* Group Actions */}
        <View style={styles.groupActionsRow}>
          {group.kind !== 'friend' && <TouchableOpacity
            testID="share-invite-btn"
            style={styles.groupActionChip}
            onPress={shareInviteLink}
            activeOpacity={0.7}
          >
            <Feather name="share-2" size={14} color={Colors.primary} />
            <Text style={styles.groupActionText}>Invite</Text>
          </TouchableOpacity>}
          <TouchableOpacity
            testID="recurring-btn"
            style={styles.groupActionChip}
            onPress={() => router.push({ pathname: '/recurring', params: { groupId: id, groupName: group.name } })}
            activeOpacity={0.7}
          >
            <Feather name="repeat" size={14} color={Colors.primary} />
            <Text style={styles.groupActionText}>Recurring</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="send-reminder-btn"
            style={styles.groupActionChip}
            onPress={async () => {
              setSendingReminder(true);
              try {
                const result = await api.post('/api/send-reminder', { group_id: id });
                Alert.alert('Success', result.message);
              } catch (e: any) {
                Alert.alert('Error', e.message || 'Failed to send reminders');
              } finally {
                setSendingReminder(false);
              }
            }}
            activeOpacity={0.7}
            disabled={sendingReminder}
          >
            {sendingReminder ? (
              <ActivityIndicator size="small" color={Colors.primary} />
            ) : (
              <>
                <Feather name="bell" size={14} color={Colors.primary} />
                <Text style={styles.groupActionText}>Remind</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity accessibilityRole="button" onPress={()=>router.push({pathname:'/group-history' as any,params:{groupId:id}})} style={{padding:14,flexDirection:'row',alignItems:'center',gap:8,marginBottom:12,borderRadius:10,backgroundColor:Colors.surface}}>
          <Feather name="clock" size={18} color={Colors.primaryDark}/><Text style={{color:Colors.textPrimary,fontWeight:'600',flex:1}}>Transaction history & restore</Text><Feather name="chevron-right" size={18} color={Colors.secondary}/>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={()=>router.push({pathname:'/group-settings' as any,params:{groupId:id}})} style={{padding:14,backgroundColor:Colors.surface,borderRadius:10,marginBottom:12}}><Text style={{color:Colors.primaryDark,fontWeight:'700'}}>Group settings & exports</Text></TouchableOpacity>
        {/* Tab Toggle */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            testID="expenses-tab"
            style={[styles.tab, activeTab === 'expenses' && styles.tabActive]}
            onPress={() => setActiveTab('expenses')}
          >
            <Text style={[styles.tabText, activeTab === 'expenses' && styles.tabTextActive]}>Expenses</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="balances-tab"
            style={[styles.tab, activeTab === 'balances' && styles.tabActive]}
            onPress={() => setActiveTab('balances')}
          >
            <Text style={[styles.tabText, activeTab === 'balances' && styles.tabTextActive]}>Balances</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'expenses' ? (
          <>
            {expenses.length === 0 ? (
              <View style={styles.emptyState}>
                <Feather name="file-text" size={40} color={Colors.border} />
                <Text style={styles.emptyText}>No expenses yet</Text>
              </View>
            ) : (
              expenses.map((expense) => (
                <TouchableOpacity
                  key={expense.expense_id}
                  testID={`expense-${expense.expense_id}`}
                  style={styles.expenseRow}
                  onPress={() => router.push(`/expense/${expense.expense_id}`)}
                  onLongPress={() => deleteExpense(expense.expense_id)}
                  activeOpacity={0.7}
                >
                  <View style={styles.categoryIcon}>
                    <Feather
                      name={(CATEGORY_ICONS[expense.category] || 'more-horizontal') as any}
                      size={18}
                      color={Colors.textPrimary}
                    />
                  </View>
                  <View style={styles.expenseInfo}>
                    <Text style={styles.expenseDesc}>{expense.description}</Text>
                    <Text style={styles.expenseMeta}>
                      {(expense.payments?.length || 0) > 1 ? 'Multiple people' : getMemberName(expense.paid_by)} paid · {formatDate(expense.created_at)}
                    </Text>
                  </View>
                  <View style={styles.expenseAmountContainer}>
                    <Text style={styles.expenseAmount}>
                      {expense.currency} {expense.amount.toFixed(2)}
                    </Text>
                    <Text style={styles.splitLabel}>{expense.split_type}</Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </>
        ) : (
          <>
            {/* Net Balances */}
            {group.balances && group.balances.length > 0 && (
              <View style={styles.balanceSection}>
                <Text style={styles.subsectionTitle}>NET BALANCES</Text>
                {group.balances.map((b) => (
                  <View key={b.user_id + ':' + b.currency} style={styles.balanceRow}>
                    <View style={styles.memberAvatar}>
                      <Text style={styles.memberAvatarText}>{b.name.charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text style={styles.balanceName}>
                      {b.user_id === user?.user_id ? 'You' : b.name}
                    </Text>
                    <Text style={[styles.balanceAmount, {
                      color: b.balance > 0 ? Colors.success : b.balance < 0 ? Colors.danger : Colors.secondary
                    }]}>
                      {b.balance > 0 ? '+' : ''}{b.currency} {b.balance.toFixed(2)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Simplified Debts */}
            {group.simplified_debts && group.simplified_debts.length > 0 && (
              <View style={styles.balanceSection}>
                <Text style={styles.subsectionTitle}>SIMPLIFIED DEBTS</Text>
                {group.simplified_debts.map((debt, idx) => (
                  <View key={idx} style={styles.debtRow}>
                    <View style={styles.debtInfo}>
                      <Text style={styles.debtNames}>
                        <Text style={{ fontWeight: '700' }}>
                          {debt.from_user === user?.user_id ? 'You' : debt.from_name}
                        </Text>
                        {' owes '}
                        <Text style={{ fontWeight: '700' }}>
                          {debt.to_user === user?.user_id ? 'You' : debt.to_name}
                        </Text>
                      </Text>
                    </View>
                    <Text style={styles.debtAmount}>{debt.currency} {debt.amount.toFixed(2)}</Text>
                  </View>
                ))}
              </View>
            )}

            {(!group.balances || group.balances.length === 0) && (
              <View style={styles.emptyState}>
                <Feather name="check-circle" size={40} color={Colors.success} />
                <Text style={styles.emptyText}>All settled up!</Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Bottom Actions */}
      <View style={styles.bottomActions}>
        <TouchableOpacity
          testID="add-expense-from-group"
          style={styles.actionBtn}
          onPress={() => router.push({ pathname: '/add-expense', params: { groupId: id, groupName: group.name } })}
          activeOpacity={0.7}
        >
          <Feather name="plus" size={20} color={Colors.textInverse} />
          <Text style={styles.actionBtnText}>Add Expense</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="settle-up-from-group"
          style={[styles.actionBtn, styles.settleBtn]}
          onPress={() => router.push({ pathname: '/settle-up', params: { groupId: id, groupName: group.name } })}
          activeOpacity={0.7}
        >
          <Feather name="check-circle" size={20} color={Colors.primary} />
          <Text style={[styles.actionBtnText, { color: Colors.primary }]}>Settle Up</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', paddingHorizontal:20 },
  errorText: { fontSize: 16, color: Colors.textSecondary },
  scrollContent: { paddingHorizontal: Spacing.lg, paddingBottom: 120 },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: Spacing.md, paddingBottom: Spacing.md },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  headerInfo: { flex: 1 },
  headerBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  groupName: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  memberCount: { fontSize: 14, color: Colors.textSecondary, marginTop: 2 },
  membersRow: { marginBottom: Spacing.sm },
  groupActionsRow: { flexDirection: 'row', flexWrap:'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  groupActionChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: Spacing.md, minHeight:44,paddingVertical: 8,
    borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  groupActionText: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  memberChip: { alignItems: 'center', marginRight: Spacing.md, width: 60 },
  memberAvatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
  },
  memberAvatarText: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  memberName: { fontSize: 12, color: Colors.textSecondary, marginTop: 4, textAlign: 'center' },
  tabRow: {
    flexDirection: 'row', backgroundColor: Colors.surfaceSecondary,
    borderRadius: BorderRadius.sm, padding: 4, marginBottom: Spacing.md,
  },
  tab: { flex: 1, paddingVertical: Spacing.sm, alignItems: 'center', borderRadius: 6 },
  tabActive: { backgroundColor: Colors.surface, ...Shadows.sm },
  tabText: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  tabTextActive: { color: Colors.textPrimary },
  emptyState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 16, fontWeight: '600', color: Colors.textSecondary, marginTop: Spacing.md },
  expenseRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  categoryIcon: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  expenseInfo: { flex: 1 },
  expenseDesc: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  expenseMeta: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  expenseAmountContainer: { alignItems: 'flex-end' },
  expenseAmount: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  splitLabel: { fontSize: 11, color: Colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  balanceSection: { marginBottom: Spacing.lg },
  subsectionTitle: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  balanceRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  balanceName: { flex: 1, fontSize: 16, fontWeight: '500', color: Colors.textPrimary, marginLeft: Spacing.md },
  balanceAmount: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  debtRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  debtInfo: { flex: 1, marginRight: Spacing.md },
  debtNames: { fontSize: 15, color: Colors.textPrimary, lineHeight: 22 },
  debtAmount: { fontSize: 17, fontWeight: '700', color: Colors.danger, fontVariant: ['tabular-nums'] },
  bottomActions: {
    flexDirection: 'row', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    paddingBottom: 12, backgroundColor: Colors.surface,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 52,
  },
  actionBtnText: { fontSize: 15, fontWeight: '600', color: Colors.textInverse },
  settleBtn: {
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
});
