import React, { useState, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  TextInput, Alert, ActivityIndicator, Share, KeyboardAvoidingView, Platform
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Group } from '../src/types';

const FREQUENCIES = [
  { key: 'weekly', label: 'Weekly' },
  { key: 'fortnightly', label: 'Every 2 weeks' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

export default function RecurringExpenseScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ groupId?: string; groupName?: string }>();

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState(params.groupId || '');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(user?.default_currency || 'USD');
  const [startDate, setStartDate] = useState('');
  const [category, setCategory] = useState('Others');
  const [frequency, setFrequency] = useState('monthly');
  const [loading, setLoading] = useState(false);
  const [recurringList, setRecurringList] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    fetchGroups();
    fetchRecurring();
  }, []);

  const fetchGroups = async () => {
    try {
      const data = await api.get('/api/groups');
      setGroups(data);
      if (!selectedGroupId && data.length > 0) setSelectedGroupId(data[0].group_id);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchRecurring = async () => {
    try {
      const data = await api.get('/api/recurring-expenses');
      setRecurringList(data);
    } catch (e) {
      console.error(e);
    }
  };

  const selectedGroup = groups.find(g => g.group_id === selectedGroupId);

  const handleCreate = async () => {
    if (!description.trim() || !amount || parseFloat(amount) <= 0) {
      Alert.alert('Error', 'Enter a valid description and amount');
      return;
    }
    setLoading(true);
    try {
      await api.post('/api/recurring-expenses', {
        group_id: selectedGroupId,
        description: description.trim(),
        amount: parseFloat(amount),
        currency,
        category,
        paid_by: user?.user_id,
        frequency,
        next_due: startDate || undefined,
      });
      setShowForm(false);
      setDescription('');
      setAmount('');
      setStartDate('');
      fetchRecurring();
      Alert.alert('Success', 'Recurring expense created!');
    } catch (e) {
      Alert.alert('Error', 'Failed to create recurring expense');
    } finally {
      setLoading(false);
    }
  };

  const triggerRecurring = async (recurringId: string) => {
    try {
      await api.post(`/api/recurring-expenses/${recurringId}/trigger`, {});
      fetchRecurring();
      Alert.alert('Success', 'Due expense recorded!');
    } catch (e) {
      Alert.alert('Error', 'Failed to trigger recurring expense');
    }
  };

  const deleteRecurring = (id: string) => {
    Alert.alert('Delete', 'Remove this recurring expense?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          await api.delete(`/api/recurring-expenses/${id}`);
          fetchRecurring();
        }
      }
    ]);
  };

  const getFrequencyIcon = (freq: string) => {
    switch (freq) {
      case 'weekly': return 'calendar';
      case 'monthly': return 'calendar';
      case 'yearly': return 'calendar';
      default: return 'repeat';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity testID="back-from-recurring" onPress={() => router.back()}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Recurring Expenses</Text>
          <TouchableOpacity testID="toggle-recurring-form" onPress={() => setShowForm(!showForm)}>
            <Feather name={showForm ? 'x' : 'plus'} size={24} color={Colors.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Create Form */}
          {showForm && (
            <View style={styles.formCard}>
              <Text style={styles.formTitle}>New Recurring Expense</Text>

              <TextInput
                testID="recurring-desc-input"
                style={styles.textInput}
                placeholder="Description (e.g., Monthly Rent)"
                placeholderTextColor={Colors.secondary}
                value={description}
                onChangeText={setDescription}
              />

              <View style={styles.amountRow}>
                <TextInput
                  testID="recurring-amount-input"
                  style={[styles.textInput, { flex: 1 }]}
                  placeholder="Amount"
                  placeholderTextColor={Colors.secondary}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                />
                <TouchableOpacity
                  style={[styles.currencyBtn, { marginLeft: 8 }]}
                  onPress={() => setCurrency(currency === 'USD' ? 'EUR' : currency === 'EUR' ? 'GBP' : currency === 'GBP' ? 'INR' : 'USD')}
                >
                  <Text style={styles.currencyBtnText}>{currency}</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>FIRST DUE DATE (optional)</Text>
              <TextInput style={styles.textInput} value={startDate} onChangeText={setStartDate} placeholder="YYYY-MM-DD · today if blank" placeholderTextColor={Colors.secondary} autoCapitalize="none"/>
              {/* Frequency */}
              <Text style={styles.fieldLabel}>FREQUENCY</Text>
              <View style={styles.freqRow}>
                {FREQUENCIES.map((f) => (
                  <TouchableOpacity
                    key={f.key}
                    testID={`freq-${f.key}`}
                    style={[styles.freqChip, frequency === f.key && styles.freqChipActive]}
                    onPress={() => setFrequency(f.key)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.freqChipText, frequency === f.key && styles.freqChipTextActive]}>
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Group */}
              <Text style={styles.fieldLabel}>GROUP</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {groups.map((g) => (
                  <TouchableOpacity
                    key={g.group_id}
                    style={[styles.chip, selectedGroupId === g.group_id && styles.chipActive]}
                    onPress={() => setSelectedGroupId(g.group_id)}
                  >
                    <Text style={[styles.chipText, selectedGroupId === g.group_id && styles.chipTextActive]}>
                      {g.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TouchableOpacity
                testID="create-recurring-btn"
                style={styles.createBtn}
                onPress={handleCreate}
                disabled={loading}
                activeOpacity={0.7}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.textInverse} />
                ) : (
                  <Text style={styles.createBtnText}>Create Recurring Expense</Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* Recurring List */}
          {recurringList.length === 0 ? (
            <View style={styles.emptyState}>
              <Feather name="repeat" size={48} color={Colors.border} />
              <Text style={styles.emptyText}>No recurring expenses</Text>
              <Text style={styles.emptySubtext}>Set up automatic expense splitting for rent, subscriptions, etc.</Text>
            </View>
          ) : (
            recurringList.map((rec) => (
              <View key={rec.recurring_id} style={styles.recurringCard}>
                <View style={styles.recurringTop}>
                  <View style={styles.recurringIcon}>
                    <Feather name="repeat" size={18} color={Colors.success} />
                  </View>
                  <View style={styles.recurringInfo}>
                    <Text style={styles.recurringDesc}>{rec.description}</Text>
                    <Text style={styles.recurringMeta}>
                      {rec.currency} {rec.amount?.toFixed(2)} · {rec.frequency} · {rec.category}
                    </Text>
                    <Text style={styles.recurringMeta}>Next: {new Date(rec.next_due).toLocaleDateString()}</Text>
                  </View>
                </View>
                <View style={styles.recurringActions}>
                  <TouchableOpacity
                    testID={`trigger-${rec.recurring_id}`}
                    disabled={new Date(rec.next_due).getTime() > Date.now()}
                    style={[styles.triggerBtn, {opacity: new Date(rec.next_due).getTime() > Date.now() ? 0.45 : 1}]}
                    onPress={() => triggerRecurring(rec.recurring_id)}
                    activeOpacity={0.7}
                  >
                    <Feather name="play" size={14} color={Colors.textInverse} />
                    <Text style={styles.triggerBtnText}>Run due expense</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID={`delete-recurring-${rec.recurring_id}`}
                    onPress={() => deleteRecurring(rec.recurring_id)}
                    style={styles.deleteBtn}
                  >
                    <Feather name="trash-2" size={16} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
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
  scrollContent: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: 100 },
  formCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.lg,
    padding: Spacing.lg, marginBottom: Spacing.lg, ...Shadows.md,
  },
  formTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.md },
  textInput: {
    backgroundColor: Colors.background, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, minHeight: 52,
    paddingHorizontal: Spacing.md, fontSize: 16, color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  currencyBtn: {
    paddingHorizontal: Spacing.md, minHeight: 52, justifyContent: 'center',
    borderRadius: BorderRadius.md, backgroundColor: Colors.surfaceSecondary,
  },
  currencyBtnText: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  fieldLabel: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.sm,
  },
  freqRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  freqChip: {
    flex: 1, paddingVertical: Spacing.sm, alignItems: 'center',
    borderRadius: BorderRadius.sm, backgroundColor: Colors.background,
    borderWidth: 1, borderColor: Colors.border,
  },
  freqChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  freqChipText: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  freqChipTextActive: { color: Colors.textInverse },
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.border,
    marginRight: Spacing.sm, backgroundColor: Colors.background, marginBottom: Spacing.md,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  chipTextActive: { color: Colors.textInverse },
  createBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.pill,
    minHeight: 52, justifyContent: 'center', alignItems: 'center',
  },
  createBtnText: { fontSize: 16, fontWeight: '600', color: Colors.textInverse },
  emptyState: { alignItems: 'center', paddingVertical: Spacing.xxl },
  emptyText: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  recurringCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  recurringTop: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  recurringIcon: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.successLight, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  recurringInfo: { flex: 1 },
  recurringDesc: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  recurringMeta: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  recurringActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
  triggerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: Colors.success, borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.md, paddingVertical: 6,
  },
  triggerBtnText: { fontSize: 13, fontWeight: '600', color: Colors.textInverse },
  deleteBtn: { padding: Spacing.sm },
});
