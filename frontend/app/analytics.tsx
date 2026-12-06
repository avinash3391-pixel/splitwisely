import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl, Dimensions
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { api } from '../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BAR_MAX_WIDTH = SCREEN_WIDTH - 160;

const CATEGORY_COLORS: Record<string, string> = {
  'Food & Drink': '#E07C4F', 'Groceries': '#4CAF50', 'Transportation': '#2196F3',
  'Entertainment': '#9C27B0', 'Shopping': '#FF5722', 'Utilities': '#607D8B',
  'Rent': '#795548', 'Travel': '#00BCD4', 'Healthcare': '#F44336',
  'Education': '#3F51B5', 'Personal': '#FF9800', 'Sports': '#8BC34A',
  'Gifts': '#E91E63', 'Business': '#455A64', 'Others': '#9E9E9E',
};

interface SpendingData {
  currency: string;
  available_currencies: string[];
  total_spent: number;
  by_category: { category: string; amount: number }[];
  by_month: { month: string; amount: number }[];
  by_group: { group: string; amount: number }[];
  expense_count: number;
  top_category: string;
}

export default function AnalyticsScreen() {
  const router = useRouter();
  const [data, setData] = useState<SpendingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [currency, setCurrency] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const result = await api.get(`/api/analytics/spending?days=${days}${currency ? '&currency=' + encodeURIComponent(currency) : ''}`);
      setData(result);
    } catch (e) {
      console.error('Analytics fetch error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [days, currency]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchData();
    }, [fetchData])
  );

  const formatMonth = (month: string) => {
    const [y, m] = month.split('-');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months[parseInt(m) - 1] || m;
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

  const maxCategoryAmount = Math.max(...(data?.by_category?.map(c => c.amount) || [1]));

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchData(); }} tintColor={Colors.primary} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity testID="back-from-analytics" onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>Analytics</Text>
        </View>

        {/* Period Selector */}
        <View style={styles.periodRow}>
          {[7, 30, 90, 365].map((d) => (
            <TouchableOpacity
              key={d}
              testID={`period-${d}`}
              style={[styles.periodChip, days === d && styles.periodChipActive]}
              onPress={() => setDays(d)}
              activeOpacity={0.7}
            >
              <Text style={[styles.periodText, days === d && styles.periodTextActive]}>
                {d === 7 ? '7D' : d === 30 ? '30D' : d === 90 ? '3M' : '1Y'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 12}}>
          {(data?.available_currencies || []).map(c => <TouchableOpacity key={c} onPress={() => setCurrency(c)} style={[styles.periodChip, data?.currency === c && styles.periodChipActive]}><Text style={[styles.periodText, data?.currency === c && styles.periodTextActive]}>{c}</Text></TouchableOpacity>)}
        </ScrollView>
        {/* Summary Card */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>TOTAL YOUR SHARE</Text>
          <Text style={styles.summaryAmount}>{data?.currency || ''} {data?.total_spent?.toFixed(2) || '0.00'}</Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Feather name="file-text" size={16} color={Colors.secondary} />
              <Text style={styles.summaryItemText}>{data?.expense_count || 0} expenses</Text>
            </View>
            <View style={styles.summaryItem}>
              <Feather name="tag" size={16} color={Colors.secondary} />
              <Text style={styles.summaryItemText}>Top: {data?.top_category || 'N/A'}</Text>
            </View>
          </View>
        </View>

        {/* Category Breakdown */}
        {data?.by_category && data.by_category.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SPENDING BY CATEGORY</Text>
            {data.by_category.map((cat) => (
              <View key={cat.category} style={styles.categoryRow}>
                <View style={styles.categoryInfo}>
                  <View style={[styles.categoryDot, { backgroundColor: CATEGORY_COLORS[cat.category] || '#9E9E9E' }]} />
                  <Text style={styles.categoryName}>{cat.category}</Text>
                </View>
                <View style={styles.categoryBarContainer}>
                  <View
                    style={[
                      styles.categoryBar,
                      {
                        width: Math.max(4, (cat.amount / maxCategoryAmount) * BAR_MAX_WIDTH * 0.6),
                        backgroundColor: CATEGORY_COLORS[cat.category] || '#9E9E9E',
                      }
                    ]}
                  />
                </View>
                <Text style={styles.categoryAmount}>{data?.currency} {cat.amount.toFixed(2)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Monthly Trend */}
        {data?.by_month && data.by_month.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>MONTHLY TREND</Text>
            <View style={styles.monthChart}>
              {data.by_month.map((month) => {
                const maxMonth = Math.max(...data.by_month.map(m => m.amount));
                const height = Math.max(8, (month.amount / maxMonth) * 120);
                return (
                  <View key={month.month} style={styles.monthBarContainer}>
                    <Text style={styles.monthAmount}>{data?.currency} {month.amount.toFixed(0)}</Text>
                    <View style={[styles.monthBar, { height }]} />
                    <Text style={styles.monthLabel}>{formatMonth(month.month)}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* By Group */}
        {data?.by_group && data.by_group.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SPENDING BY GROUP</Text>
            {data.by_group.map((group) => (
              <View key={group.group} style={styles.groupRow}>
                <View style={styles.groupIcon}>
                  <Text style={styles.groupIconText}>{group.group.charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={styles.groupName}>{group.group}</Text>
                <Text style={styles.groupAmount}>{data?.currency} {group.amount.toFixed(2)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Empty State */}
        {(!data || data.expense_count === 0) && (
          <View style={styles.emptyState}>
            <Feather name="bar-chart-2" size={48} color={Colors.border} />
            <Text style={styles.emptyText}>No spending data yet</Text>
            <Text style={styles.emptySubtext}>Add expenses to see your analytics</Text>
          </View>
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
  periodRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  periodChip: {
    flex: 1, paddingVertical: Spacing.sm, alignItems: 'center',
    borderRadius: BorderRadius.sm, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border,
  },
  periodChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  periodText: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  periodTextActive: { color: Colors.textInverse },
  summaryCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.lg,
    padding: Spacing.lg, marginBottom: Spacing.lg, ...Shadows.md,
  },
  summaryLabel: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary, letterSpacing: 1 },
  summaryAmount: {
    fontSize: 40, fontWeight: '800', color: Colors.textPrimary,
    letterSpacing: -1.5, fontVariant: ['tabular-nums'], marginVertical: Spacing.sm,
  },
  summaryRow: { flexDirection: 'row', gap: Spacing.lg },
  summaryItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  summaryItemText: { fontSize: 14, color: Colors.textSecondary },
  section: { marginBottom: Spacing.xl },
  sectionTitle: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  categoryRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.sm, minHeight: 40,
  },
  categoryInfo: { flexDirection: 'row', alignItems: 'center', width: 120 },
  categoryDot: { width: 10, height: 10, borderRadius: 5, marginRight: Spacing.sm },
  categoryName: { fontSize: 14, fontWeight: '500', color: Colors.textPrimary },
  categoryBarContainer: { flex: 1, marginRight: Spacing.sm },
  categoryBar: { height: 20, borderRadius: 4 },
  categoryAmount: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary, fontVariant: ['tabular-nums'], width: 70, textAlign: 'right' },
  monthChart: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around',
    height: 180, backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, ...Shadows.sm,
  },
  monthBarContainer: { alignItems: 'center', flex: 1 },
  monthAmount: { fontSize: 11, fontWeight: '600', color: Colors.textSecondary, marginBottom: 4 },
  monthBar: { width: 24, backgroundColor: Colors.primary, borderRadius: 4 },
  monthLabel: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary, marginTop: 4 },
  groupRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  groupIcon: {
    width: 36, height: 36, borderRadius: 8,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  groupIconText: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  groupName: { flex: 1, fontSize: 15, fontWeight: '500', color: Colors.textPrimary },
  groupAmount: { fontSize: 15, fontWeight: '700', color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  emptyState: { alignItems: 'center', paddingVertical: Spacing.xxl },
  emptyText: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs },
});
