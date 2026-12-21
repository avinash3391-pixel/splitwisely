import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  TextInput, ActivityIndicator
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { api } from '../src/utils/api';

import { Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

const CATEGORIES = [
  'All', 'Food & Drink', 'Groceries', 'Transportation', 'Entertainment',
  'Shopping', 'Utilities', 'Rent', 'Travel', 'Healthcare',
  'Education', 'Personal', 'Sports', 'Gifts', 'Business', 'Others'
];

interface SearchExpense {
  expense_id: string;
  description: string;
  amount: number;
  currency: string;
  category: string;
  paid_by: string;
  group_name: string;
  created_at: string;
}

export default function SearchScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const router = useRouter();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [results, setResults] = useState<SearchExpense[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [currency,setCurrency]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[min,setMin]=useState(''),[max,setMax]=useState(''),[more,setMore]=useState(false),[error,setError]=useState('');

  const handleSearch = useCallback(async (append=false) => {
    setLoading(true);setError('');
    setSearched(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.append('q', query.trim());
      if (selectedCategory !== 'All') params.append('category', selectedCategory);
      for(const [k,v] of Object.entries({currency:currency.toUpperCase(),start_date:start,end_date:end,min_amount:min,max_amount:max}))if(v)params.append(k,v);
      params.append('limit','50');params.append('offset',String(append?results.length:0));
      const data = await api.get(`/api/expenses/search/all?${params.toString()}`);
      setResults(old=>append?[...old,...data]:data);setMore(data.length===50);
    } catch (e:any) {
      setError(e.message||'Search failed');
    } finally {
      setLoading(false);
    }
  }, [query, selectedCategory,currency,start,end,min,max,results.length]);

  const refresh = React.useRef(()=>{});
  React.useEffect(()=>{refresh.current=()=>{if(searched) void handleSearch();};},[searched,handleSearch]);
  useFocusEffect(useCallback(()=>{refresh.current();}, []));

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity testID="back-from-search" onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Search</Text>
      </View>

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInputRow}>
          <Feather name="search" size={20} color={Colors.secondary} />
          <TextInput
            testID="search-input"
            style={styles.searchInput}
            placeholder="Search expenses..."
            placeholderTextColor={Colors.secondary}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={()=>handleSearch()}
            returnKeyType="search"
            autoFocus
          />
          {query.length > 0 && (
            <TouchableOpacity testID="clear-search" onPress={() => { setQuery(''); setResults([]); setSearched(false); }}>
              <Feather name="x-circle" size={18} color={Colors.secondary} />
            </TouchableOpacity>
          )}
        </View>

        <View style={{gap:8,marginTop:10}}>{[{v:currency,set:setCurrency,label:'Currency code (optional)'},{v:start,set:setStart,label:'From YYYY-MM-DD'},{v:end,set:setEnd,label:'To YYYY-MM-DD'},{v:min,set:setMin,label:'Minimum amount'},{v:max,set:setMax,label:'Maximum amount'}].map(f=><TextInput key={f.label} accessibilityLabel={f.label} placeholder={f.label} value={f.v} onChangeText={f.set} style={{padding:9,borderWidth:1,borderColor:Colors.border,borderRadius:8,color:Colors.textPrimary}}/>)}</View>
        {error?<Text style={{color:Colors.danger}}>{error}</Text>:null}
        {/* Category Filter */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll}>
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              testID={`filter-${cat}`}
              style={[styles.filterChip, selectedCategory === cat && styles.filterChipActive]}
              onPress={() => { setSelectedCategory(cat); }}
              activeOpacity={0.7}
            >
              <Text style={[styles.filterChipText, selectedCategory === cat && styles.filterChipTextActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <TouchableOpacity
          testID="search-btn"
          style={styles.searchBtn}
          onPress={()=>handleSearch()}
          activeOpacity={0.7}
        >
          <Feather name="search" size={18} color={Colors.textInverse} />
          <Text style={styles.searchBtnText}>Search</Text>
        </TouchableOpacity>
      </View>

      {/* Results */}
      <ScrollView contentContainerStyle={styles.resultsContent}>
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : searched && results.length === 0 ? (
          <View style={styles.centerState}>
            <Feather name="search" size={40} color={Colors.border} />
            <Text style={styles.emptyText}>No results found</Text>
            <Text style={styles.emptySubtext}>Try different keywords or filters</Text>
          </View>
        ) : (
          <>
            {searched && (
              <Text style={styles.resultCount}>{results.length} result{results.length !== 1 ? 's' : ''}</Text>
            )}
            {results.map((expense) => (
              <TouchableOpacity
                key={expense.expense_id}
                testID={`search-result-${expense.expense_id}`}
                style={styles.resultCard}
                onPress={() => router.push(`/expense/${expense.expense_id}`)}
                activeOpacity={0.7}
              >
                <View style={styles.resultTop}>
                  <View style={styles.resultLeft}>
                    <Text style={styles.resultDesc}>{expense.description}</Text>
                    <Text style={styles.resultMeta}>
                      {expense.group_name} · {expense.category} · {formatDate(expense.created_at)}
                    </Text>
                  </View>
                  <Text style={styles.resultAmount}>
                    {expense.currency} {expense.amount.toFixed(2)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
            {more&&<TouchableOpacity onPress={()=>handleSearch(true)} style={styles.searchBtn}><Text style={styles.searchBtnText}>Load more</Text></TouchableOpacity>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  backBtn: { width: 44, height: 44, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  searchContainer: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  searchInputRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.md,
    minHeight: 52,
  },
  searchInput: { flex: 1, fontSize: 16, color: Colors.textPrimary },
  categoryScroll: { marginTop: Spacing.md },
  filterChip: {
    paddingHorizontal: Spacing.md, paddingVertical: 6,
    borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.border,
    marginRight: Spacing.xs, backgroundColor: Colors.surface,
  },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterChipText: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  filterChipTextActive: { color: Colors.textInverse },
  searchBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm,
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 48, marginTop: Spacing.md,
  },
  searchBtnText: { fontSize: 15, fontWeight: '600', color: Colors.textInverse },
  resultsContent: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: 24 },
  centerState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 17, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs },
  resultCount: {
    fontSize: 13, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 0.5, marginBottom: Spacing.md,
  },
  resultCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  resultTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  resultLeft: { flex: 1, marginRight: Spacing.md },
  resultDesc: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  resultMeta: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  resultAmount: { fontSize: 17, fontWeight: '700', color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
});
