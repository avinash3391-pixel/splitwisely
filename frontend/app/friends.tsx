import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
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
  shared_groups: string[];
}

export default function FriendsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchFriends = useCallback(async () => {
    try {
      const data = await api.get('/api/friends');
      setFriends(data);
    } catch (e) {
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

  const totalOwed = friends.filter(f => f.balance > 0).reduce((sum, f) => sum + f.balance, 0);
  const totalOwe = friends.filter(f => f.balance < 0).reduce((sum, f) => sum + Math.abs(f.balance), 0);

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
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchFriends(); }} tintColor={Colors.primary} />
        }
      >
        <View style={styles.header}>
          <TouchableOpacity testID="back-from-friends" onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>Friends</Text>
        </View>

        {/* Summary */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, { borderLeftColor: Colors.success }]}>
            <Text style={styles.summaryLabel}>Owed to you</Text>
            <Text style={[styles.summaryAmount, { color: Colors.success }]}>
              +${totalOwed.toFixed(2)}
            </Text>
          </View>
          <View style={[styles.summaryCard, { borderLeftColor: Colors.danger }]}>
            <Text style={styles.summaryLabel}>You owe</Text>
            <Text style={[styles.summaryAmount, { color: Colors.danger }]}>
              -${totalOwe.toFixed(2)}
            </Text>
          </View>
        </View>

        {/* Friends List */}
        {friends.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="user-plus" size={48} color={Colors.border} />
            <Text style={styles.emptyText}>No friends yet</Text>
            <Text style={styles.emptySubtext}>Create a group and add members to see friends here</Text>
          </View>
        ) : (
          friends.map((friend) => (
            <View key={friend.user_id} testID={`friend-${friend.user_id}`} style={styles.friendCard}>
              <View style={styles.friendAvatar}>
                <Text style={styles.friendAvatarText}>{friend.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.friendInfo}>
                <Text style={styles.friendName}>{friend.name}</Text>
                <Text style={styles.friendEmail}>{friend.email}</Text>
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
                {friend.balance === 0 ? (
                  <Text style={[styles.friendBalance, { color: Colors.secondary }]}>Settled</Text>
                ) : friend.balance > 0 ? (
                  <>
                    <Text style={styles.friendBalanceLabel}>owes you</Text>
                    <Text style={[styles.friendBalance, { color: Colors.success }]}>
                      +${friend.balance.toFixed(2)}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.friendBalanceLabel}>you owe</Text>
                    <Text style={[styles.friendBalance, { color: Colors.danger }]}>
                      -${Math.abs(friend.balance).toFixed(2)}
                    </Text>
                  </>
                )}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: Spacing.lg, paddingBottom: 100 },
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
  emptyState: { alignItems: 'center', paddingVertical: Spacing.xxl },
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
