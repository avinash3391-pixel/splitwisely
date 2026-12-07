import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { api } from '../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

const money = (amount: number, code: string) => {
  try { return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: code }).format(amount); }
  catch { return `${code} ${amount.toFixed(2)}`; }
};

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
  const {Colors,styles}=useUiStyles(makeStyles);
  const router = useRouter();
  const [data, setData] = useState<SpendingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);
  const [currency, setCurrency] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const requestId=useRef(0);
  const [selectedMonth,setSelectedMonth]=useState('');

  const fetchData = useCallback(async () => {
    const id=++requestId.current;
    try {
      const result = await api.get(`/api/analytics/spending?days=${days}${currency ? '&currency=' + encodeURIComponent(currency) : ''}`);
      if(id!==requestId.current)return;
      setData(result);
      setSelectedMonth('');
      setError('');
    } catch (e) {
      if(id!==requestId.current)return;
      setError('Could not load analytics. Pull down to retry.');
      setData(null);
      console.error('Analytics fetch error:', e);
    } finally {
      if(id===requestId.current){setLoading(false);setRefreshing(false);}
    }
  }, [days, currency]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchData();
      return()=>{requestId.current++;};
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

  const code = data?.currency || currency || 'USD';
  const total = data?.total_spent || 0;
  const maxMonth = Math.max(1, ...(data?.by_month || []).map(m => m.amount));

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

        {!!data?.available_currencies?.length && <View style={styles.currencyRow}>
          <Text style={styles.currencyLabel}>Currency</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.currencyOptions}>
            {data.available_currencies.map(c => <TouchableOpacity key={c} accessibilityRole="button" accessibilityState={{selected:code===c}} onPress={() => setCurrency(c)} style={[styles.currencyChip, code === c && styles.periodChipActive]}><Text style={[styles.periodText, code === c && styles.periodTextActive]}>{c}</Text></TouchableOpacity>)}
          </ScrollView>
        </View>}
        {!!error && <TouchableOpacity onPress={fetchData} style={styles.summaryCard}><Text style={{color:Colors.danger}}>{error}</Text><Text style={{color:Colors.primary,marginTop:8}}>Retry</Text></TouchableOpacity>}
        {/* Summary Card */}
        {data && <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>YOUR TOTAL SHARE · {code}</Text>
          <Text style={styles.summaryAmount} adjustsFontSizeToFit numberOfLines={1}>{money(total,code)}</Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Feather name="file-text" size={16} color={Colors.secondary} />
              <Text style={styles.summaryItemText}>{data.expense_count} {data.expense_count === 1 ? 'expense' : 'expenses'}</Text>
            </View>
            <View style={styles.summaryItem}>
              <Feather name="tag" size={16} color={Colors.secondary} />
              <Text style={styles.summaryItemText}>Top: {data?.top_category || 'N/A'}</Text>
            </View>
          </View>
        </View>}

        {/* Category Breakdown */}
        {data?.by_category && data.by_category.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SPENDING BY CATEGORY</Text>
            {data.by_category.map((cat) => (
              <View key={cat.category} style={styles.categoryRow}>
                <View style={styles.categoryInfo}>
                  <View style={[styles.categoryDot, { backgroundColor: CATEGORY_COLORS[cat.category] || '#9E9E9E' }]} />
                  <Text style={styles.categoryName}>{cat.category}</Text>
                  <Text style={styles.categoryAmount}>{money(cat.amount,code)}</Text>
                </View>
                <View style={styles.categoryBarContainer}>
                  <View style={[styles.categoryBar,{width:`${total>0?Math.min(100,Math.max(0,cat.amount/total*100)):0}%`,backgroundColor:CATEGORY_COLORS[cat.category] || '#9E9E9E'}]} />
                </View>
                <Text style={styles.categoryPercent}>{total>0?Math.round(cat.amount/total*100):0}% of your share</Text>
              </View>
            ))}
          </View>
        )}

        {/* Monthly Trend */}
        {data?.by_month && data.by_month.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>MONTHLY TREND</Text>
            {data.by_month.length === 1 ? <View style={styles.singleMonth}><Feather name="calendar" size={22} color={Colors.primary}/><Text style={styles.groupName}>{formatMonth(data.by_month[0].month)} {data.by_month[0].month.slice(0,4)}</Text><Text style={styles.groupAmount}>{money(data.by_month[0].amount,code)}</Text></View> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthChart}>
              {data.by_month.map((month) => {
                const height = Math.max(2, (month.amount / maxMonth) * 88);
                return (
                  <TouchableOpacity key={month.month} accessibilityRole="button" accessibilityLabel={`${formatMonth(month.month)} ${money(month.amount,code)}`} accessibilityState={{selected:selectedMonth===month.month}} onPress={()=>setSelectedMonth(month.month)} style={[styles.monthBarContainer,selectedMonth===month.month&&{backgroundColor:Colors.primaryLight,borderRadius:8}]}>
                    <Text style={styles.monthAmount}>{money(month.amount,code)}</Text>
                    <View style={[styles.monthBar, { height }]} />
                    <Text style={styles.monthLabel}>{formatMonth(month.month)} {month.month.slice(2,4)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>}
            {!!selectedMonth&&<Text style={{marginTop:8,color:Colors.textPrimary,fontWeight:'600'}}>{formatMonth(selectedMonth)} {selectedMonth.slice(0,4)} · {money(data.by_month.find(m=>m.month===selectedMonth)?.amount||0,code)}</Text>}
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
                <Text style={styles.groupAmount}>{money(group.amount,code)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Empty State */}
        {data?.expense_count === 0 && (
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

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: Spacing.md, paddingBottom: Spacing.md },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  periodRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: 12 },
  currencyRow: {flexDirection:'row',alignItems:'center',gap:12,marginBottom:16},
  currencyLabel: {fontSize:13,fontWeight:'600',color:Colors.textSecondary},
  currencyOptions:{gap:8,paddingVertical:2,paddingRight:4},
  currencyChip:{minWidth:64,minHeight:44,paddingHorizontal:14,justifyContent:'center',alignItems:'center',borderRadius:10,borderWidth:1,borderColor:Colors.border,backgroundColor:Colors.surface},
  periodChip: {
    flex: 1, minHeight:44, justifyContent:'center', paddingVertical: Spacing.sm, alignItems: 'center',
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
    fontSize: 34, fontWeight: '800', color: Colors.textPrimary,
    letterSpacing: -1.5, fontVariant: ['tabular-nums'], marginVertical: Spacing.sm,
  },
  summaryRow: { flexDirection: 'row', flexWrap:'wrap', gap:12 },
  summaryItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  summaryItemText: { fontSize: 14, color: Colors.textSecondary },
  section: { marginBottom: 24 },
  sectionTitle: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  categoryRow: {padding:14,marginBottom:8,borderRadius:12,backgroundColor:Colors.surface,borderWidth:1,borderColor:Colors.border,gap:8},
  categoryInfo:{flexDirection:'row',alignItems:'center',gap:8},
  categoryDot:{width:9,height:9,borderRadius:5},
  categoryName:{flex:1,fontSize:14,fontWeight:'600',color:Colors.textPrimary},
  categoryBarContainer:{height:8,borderRadius:4,backgroundColor:Colors.surfaceSecondary,overflow:'hidden'},
  categoryBar:{height:8,borderRadius:4},
  categoryAmount:{fontSize:14,fontWeight:'700',color:Colors.textPrimary,fontVariant:['tabular-nums']},
  categoryPercent:{fontSize:12,color:Colors.textSecondary},
  singleMonth:{flexDirection:'row',alignItems:'center',gap:12,padding:16,backgroundColor:Colors.surface,borderRadius:12,borderWidth:1,borderColor:Colors.border},
  monthChart: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around',
    minHeight: 144, backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, gap:8,
  },
  monthBarContainer: { alignItems: 'center', minWidth:88, paddingHorizontal:8 },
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
  emptyState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs },
});
