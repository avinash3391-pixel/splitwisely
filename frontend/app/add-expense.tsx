import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  TextInput, Alert, ActivityIndicator, KeyboardAvoidingView, Platform
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Group } from '../src/types';

const CATEGORIES = [
  'Food & Drink', 'Groceries', 'Transportation', 'Entertainment',
  'Shopping', 'Utilities', 'Rent', 'Travel', 'Healthcare',
  'Education', 'Personal', 'Sports', 'Gifts', 'Business', 'Others'
];

const SPLIT_TYPES = [
  { key: 'equal', label: 'Equal' },
  { key: 'percentage', label: 'Percentage' },
  { key: 'shares', label: 'Shares' },
  { key: 'exact', label: 'Exact' },
];

export default function AddExpenseScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ groupId?: string; groupName?: string; prefillAmount?: string; prefillDescription?: string; prefillCategory?: string; prefillCurrency?: string }>();

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState(params.groupId || '');
  const [description, setDescription] = useState(params.prefillDescription || '');
  const [amount, setAmount] = useState(params.prefillAmount || '');
  const [currency, setCurrency] = useState(params.prefillCurrency || user?.default_currency || 'USD');
  const [category, setCategory] = useState(CATEGORIES.includes(params.prefillCategory || '') ? params.prefillCategory! : 'Others');
  const [paidBy, setPaidBy] = useState(user?.user_id || '');
  const [multiPayer, setMultiPayer] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState<Record<string,string>>({});
  const [excluded, setExcluded] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [splitType, setSplitType] = useState('equal');
  const [splitValues, setSplitValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [categorizing, setCategorizing] = useState(false);
  const [showCategories, setShowCategories] = useState(false);

  useEffect(() => {
    fetchGroups();
  }, []);

  const fetchGroups = async () => {
    try {
      const data = await api.get('/api/groups');
      setGroups(data);
      if (!selectedGroupId && data.length > 0) {
        setSelectedGroupId(data[0].group_id);
      }
    } catch (e) {
      console.error('Fetch groups error:', e);
    }
  };

  const selectedGroup = groups.find(g => g.group_id === selectedGroupId);

  const aiCategorize = async () => {
    if (!description.trim() || category !== 'Others') return;
    setCategorizing(true);
    try {
      const result = await api.post('/api/ai/categorize', { description });
      if (result.category) setCategory(result.category);
    } catch (e) {
      console.error('AI categorize error:', e);
    } finally {
      setCategorizing(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedGroupId) { Alert.alert('Error', 'Select a group'); return; }
    if (!description.trim()) { Alert.alert('Error', 'Enter a description'); return; }
    if (!amount || parseFloat(amount) <= 0) { Alert.alert('Error', 'Enter a valid amount'); return; }

    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0 || !selectedGroup) { Alert.alert('Invalid amount or group'); return; }
    const members = selectedGroup.members;
    const payments = multiPayer ? members.map(m => ({user_id:m.user_id, amount:Number(payerAmounts[m.user_id] || 0)})) : [];
    if (multiPayer && (payments.some(p => !Number.isFinite(p.amount) || p.amount < 0) || Math.abs(payments.reduce((sum,p)=>sum+p.amount,0)-amountNum)>0.000001)) {
      Alert.alert('Check payments', 'Payer contributions must match the expense total.'); return;
    }
    let splits: any[] = splitType === 'equal' ? members.filter(m => !excluded.includes(m.user_id)).map(m => ({user_id:m.user_id})) : [];
    if (splitType === 'equal' && !splits.length) { Alert.alert('Select at least one participant'); return; }

    if (splitType !== 'equal' && selectedGroup) {
      const members = selectedGroup.members;
      if (splitType === 'percentage') {
        let totalPct = 0;
        for (const m of members) {
          const pct = parseFloat(splitValues[m.user_id] || '0');
          totalPct += pct;
          splits.push({ user_id: m.user_id, percentage: pct });
        }
        if (Math.abs(totalPct - 100) > 0.01) {
          Alert.alert('Error', `Percentages must total 100% (currently ${totalPct.toFixed(1)}%)`);
          return;
        }
      } else if (splitType === 'shares') {
        for (const m of members) {
          splits.push({ user_id: m.user_id, shares: parseFloat(splitValues[m.user_id] || '1') });
        }
      } else if (splitType === 'exact') {
        let totalExact = 0;
        for (const m of members) {
          const amt = parseFloat(splitValues[m.user_id] || '0');
          totalExact += amt;
          splits.push({ user_id: m.user_id, amount: amt });
        }
        if (Math.abs(totalExact - amountNum) > 0.01) {
          Alert.alert('Error', `Exact amounts must total ${amountNum.toFixed(2)} (currently ${totalExact.toFixed(2)})`);
          return;
        }
      }
    }

    setLoading(true);
    try {
      await api.post('/api/expenses', {
        group_id: selectedGroupId,
        description: description.trim(),
        amount: amountNum,
        currency,
        category,
        paid_by: paidBy || user?.user_id,
        payments,
        notes: notes.trim(),
        split_type: splitType,
        splits,
      });
      router.back();
    } catch (e:any) {
      Alert.alert('Could not save expense', e.message || 'Please try again');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity testID="close-add-expense" onPress={() => router.back()}>
            <Feather name="x" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Add Expense</Text>
          <TouchableOpacity testID="submit-expense-btn" onPress={handleSubmit} disabled={loading}>
            {loading ? (
              <ActivityIndicator size="small" color={Colors.success} />
            ) : (
              <Text style={styles.saveText}>Save</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Amount Input */}
          <View style={styles.amountSection}>
            <Text style={styles.currencyLabel}>{currency}</Text>
            <TextInput
              testID="expense-amount-input"
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={Colors.border}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
            />
          </View>

          {/* Description */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>DESCRIPTION</Text>
            <View style={styles.descRow}>
              <TextInput
                testID="expense-description-input"
                style={[styles.textInput, { flex: 1 }]}
                placeholder="What was this for?"
                placeholderTextColor={Colors.secondary}
                value={description}
                onChangeText={setDescription}
                onBlur={aiCategorize}
              />
              {categorizing && <ActivityIndicator size="small" color={Colors.success} style={{ marginLeft: 8 }} />}
            </View>
          </View>

          {/* Group Selector */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>GROUP</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {groups.map((g) => (
                <TouchableOpacity
                  key={g.group_id}
                  testID={`select-group-${g.group_id}`}
                  style={[styles.chip, selectedGroupId === g.group_id && styles.chipActive]}
                  onPress={() => {setSelectedGroupId(g.group_id);setExcluded([]);setSplitValues({});setPayerAmounts({});setPaidBy(user?.user_id || '');}}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, selectedGroupId === g.group_id && styles.chipTextActive]}>
                    {g.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Paid By */}
          {selectedGroup && (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>PAID BY</Text>
              <TouchableOpacity accessibilityRole="switch" accessibilityState={{checked: multiPayer}} onPress={() => setMultiPayer(v=>!v)} style={{paddingVertical:10}}>
                <Text style={{color:Colors.primaryDark,fontWeight:'700'}}>{multiPayer ? '✓ Multiple payers · Tap for single payer' : 'Split payment between multiple payers'}</Text>
              </TouchableOpacity>
              {multiPayer ? selectedGroup.members.map(m => <View key={m.user_id} style={styles.splitInputRow}>
                <Text style={styles.splitMemberName}>{m.user_id === user?.user_id ? 'You' : m.name}</Text>
                <TextInput accessibilityLabel={'Paid by '+m.name} style={styles.splitInput} keyboardType="decimal-pad" placeholder="0.00" value={payerAmounts[m.user_id] || ''} onChangeText={v=>setPayerAmounts(old=>({...old,[m.user_id]:v}))}/>
              </View>) : <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {selectedGroup.members.map((m) => (
                  <TouchableOpacity
                    key={m.user_id}
                    testID={`paid-by-${m.user_id}`}
                    style={[styles.chip, paidBy === m.user_id && styles.chipActive]}
                    onPress={() => setPaidBy(m.user_id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.chipText, paidBy === m.user_id && styles.chipTextActive]}>
                      {m.user_id === user?.user_id ? 'You' : m.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>}
            </View>
          )}

          {/* Split Type */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>SPLIT TYPE</Text>
            <View style={styles.splitRow}>
              {SPLIT_TYPES.map((st) => (
                <TouchableOpacity
                  key={st.key}
                  testID={`split-type-${st.key}`}
                  style={[styles.splitChip, splitType === st.key && styles.splitChipActive]}
                  onPress={() => setSplitType(st.key)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.splitChipText, splitType === st.key && styles.splitChipTextActive]}>
                    {st.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {splitType === 'equal' && selectedGroup && <View style={styles.field}>
            <Text style={styles.fieldLabel}>SPLIT BETWEEN</Text>
            {selectedGroup.members.map(m => <TouchableOpacity key={m.user_id} accessibilityRole="checkbox" accessibilityState={{checked: !excluded.includes(m.user_id)}} onPress={()=>setExcluded(old=>old.includes(m.user_id)?old.filter(x=>x!==m.user_id):[...old,m.user_id])} style={styles.splitInputRow}>
              <Text style={styles.splitMemberName}>{m.user_id === user?.user_id ? 'You' : m.name}</Text><Feather name={excluded.includes(m.user_id)?'square':'check-square'} size={22} color={Colors.primaryDark}/>
            </TouchableOpacity>)}
          </View>}
          {/* Split Details */}
          {splitType !== 'equal' && selectedGroup && (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>
                {splitType === 'percentage' ? 'PERCENTAGES (must total 100%)' :
                 splitType === 'shares' ? 'SHARES' : 'EXACT AMOUNTS'}
              </Text>
              {selectedGroup.members.map((m) => (
                <View key={m.user_id} style={styles.splitInputRow}>
                  <Text style={styles.splitMemberName}>
                    {m.user_id === user?.user_id ? 'You' : m.name}
                  </Text>
                  <TextInput
                    testID={`split-value-${m.user_id}`}
                    style={styles.splitInput}
                    placeholder={splitType === 'percentage' ? '%' : splitType === 'shares' ? '1' : '0.00'}
                    placeholderTextColor={Colors.secondary}
                    value={splitValues[m.user_id] || ''}
                    onChangeText={(val) => setSplitValues({ ...splitValues, [m.user_id]: val })}
                    keyboardType="decimal-pad"
                  />
                </View>
              ))}
            </View>
          )}

          {/* Category */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>CATEGORY</Text>
            <TouchableOpacity
              testID="category-selector"
              style={styles.textInput}
              onPress={() => setShowCategories(!showCategories)}
            >
              <Text style={styles.categorySelectedText}>{category}</Text>
            </TouchableOpacity>
            {showCategories && (
              <View style={styles.categoryGrid}>
                {CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    testID={`category-${cat}`}
                    style={[styles.categoryChip, category === cat && styles.categoryChipActive]}
                    onPress={() => { setCategory(cat); setShowCategories(false); }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.categoryChipText, category === cat && styles.categoryChipTextActive]}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          <View style={styles.field}><Text style={styles.fieldLabel}>NOTES (OPTIONAL)</Text><TextInput style={styles.textInput} multiline value={notes} onChangeText={setNotes} placeholder="Add details"/></View>
          {/* Currency */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>CURRENCY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'SGD', 'AED', 'BRL', 'MXN', 'KRW', 'THB'].map((c) => (
                <TouchableOpacity
                  key={c}
                  testID={`currency-select-${c}`}
                  style={[styles.chip, currency === c && styles.chipActive]}
                  onPress={() => setCurrency(c)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, currency === c && styles.chipTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  saveText: { fontSize: 16, fontWeight: '700', color: Colors.success },
  scrollContent: { paddingHorizontal: Spacing.lg, paddingBottom: 100 },
  amountSection: { alignItems: 'center', paddingVertical: Spacing.xl },
  currencyLabel: { fontSize: 16, fontWeight: '600', color: Colors.textSecondary, marginBottom: Spacing.xs },
  amountInput: {
    fontSize: 48, fontWeight: '800', color: Colors.textPrimary,
    textAlign: 'center', fontVariant: ['tabular-nums'],
    minWidth: 200, letterSpacing: -1.5,
  },
  field: { marginBottom: Spacing.lg },
  fieldLabel: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.sm,
  },
  descRow: { flexDirection: 'row', alignItems: 'center' },
  textInput: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, minHeight: 52,
    paddingHorizontal: Spacing.md, fontSize: 16, color: Colors.textPrimary,
    justifyContent: 'center',
  },
  categorySelectedText: { fontSize: 16, color: Colors.textPrimary },
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.border,
    marginRight: Spacing.sm, backgroundColor: Colors.surface,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  chipTextActive: { color: Colors.textInverse },
  splitRow: { flexDirection: 'row', gap: Spacing.sm },
  splitChip: {
    flex: 1, paddingVertical: Spacing.sm, alignItems: 'center',
    borderRadius: BorderRadius.sm, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border,
  },
  splitChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  splitChipText: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  splitChipTextActive: { color: Colors.textInverse },
  splitInputRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  splitMemberName: { fontSize: 15, fontWeight: '500', color: Colors.textPrimary, flex: 1 },
  splitInput: {
    width: 100, backgroundColor: Colors.surface, borderRadius: BorderRadius.sm,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs, fontSize: 16, color: Colors.textPrimary,
    textAlign: 'right', fontVariant: ['tabular-nums'],
  },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  categoryChip: {
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill, backgroundColor: Colors.surface,
    borderWidth: 1, borderColor: Colors.border,
  },
  categoryChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryChipText: { fontSize: 13, fontWeight: '500', color: Colors.textPrimary },
  categoryChipTextActive: { color: Colors.textInverse },
});
