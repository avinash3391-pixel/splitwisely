import {MotionTouchable as TouchableOpacity} from '../src/components/Motion';
import React, { useState, useEffect } from 'react';
import {
  View, Text,  StyleSheet, ScrollView,
  TextInput, Alert, ActivityIndicator, KeyboardAvoidingView, Platform
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/utils/api';
import { Colors, Spacing, BorderRadius } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Group } from '../src/types';

export default function SettleUpScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ groupId?: string; groupName?: string }>();

  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState(params.groupId || '');
  const [fromUser, setFromUser] = useState(user?.user_id || '');
  const [toUser, setToUser] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(user?.default_currency || 'USD');
  const [loading, setLoading] = useState(false);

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
      console.error(e);
    }
  };

  const selectedGroup = groups.find(g => g.group_id === selectedGroupId);

  async function openUpi(){
    if(currency!=='INR'||fromUser!==user?.user_id||!toUser||!Number.isFinite(Number(amount))||Number(amount)<=0){Alert.alert('UPI payment','Select an INR payment from your account to another member.');return;}
    try{
      const recipient=await api.get('/api/groups/'+selectedGroupId+'/payment-address/'+toUser);
      if(!recipient.upi_id){Alert.alert('UPI unavailable','The recipient has not added a UPI address.');return;}
      const uri='upi://pay?pa='+encodeURIComponent(recipient.upi_id)+'&pn='+encodeURIComponent(recipient.name)+'&am='+encodeURIComponent(Number(amount).toFixed(2))+'&cu=INR';
      Alert.alert('Verify recipient','Confirm '+recipient.upi_id+' in your UPI app. Record payment here only after it succeeds.',[{text:'Cancel',style:'cancel'},{text:'Open UPI app',onPress:()=>Linking.openURL(uri).catch(()=>Alert.alert('No UPI app available'))}]);
    }catch(e:any){Alert.alert('UPI unavailable',e.message);}
  }
  const handleSubmit = async () => {
    if (!selectedGroupId) { Alert.alert('Error', 'Select a group'); return; }
    if (!toUser) { Alert.alert('Error', 'Select who you are paying'); return; }
    if (!amount || parseFloat(amount) <= 0) { Alert.alert('Error', 'Enter a valid amount'); return; }
    if (fromUser === toUser) { Alert.alert('Error', 'Cannot pay yourself'); return; }

    setLoading(true);
    try {
      await api.post('/api/settlements', {
        group_id: selectedGroupId,
        from_user: fromUser,
        to_user: toUser,
        amount: parseFloat(amount),
        currency,
      });
      Alert.alert('Success', 'Payment recorded!', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    } catch (e) {
      Alert.alert('Error', 'Failed to record payment');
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
        <View style={styles.header}>
          <TouchableOpacity testID="close-settle-up" onPress={() => router.back()}>
            <Feather name="x" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Settle Up</Text>
          <TouchableOpacity testID="submit-settlement-btn" onPress={handleSubmit} disabled={loading}>
            {loading ? (
              <ActivityIndicator size="small" color={Colors.success} />
            ) : (
              <Text style={styles.saveText}>Record</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {currency==='INR' && Platform.OS!=='web' && <TouchableOpacity onPress={openUpi} style={{padding:16,backgroundColor:Colors.primaryLight,borderRadius:12,marginVertical:12}}><Text style={{fontWeight:'700',color:Colors.primaryDark}}>Pay using UPI app</Text><Text style={{color:Colors.textSecondary}}>External payment · record only after confirmation</Text></TouchableOpacity>}
          {/* Amount */}
          <View style={styles.amountSection}>
            <Text style={styles.currencyLabel}>{currency}</Text>
            <TextInput
              testID="settle-amount-input"
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={Colors.border}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
            />
          </View>

          {/* Group */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>GROUP</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {groups.map((g) => (
                <TouchableOpacity
                  key={g.group_id}
                  testID={`settle-group-${g.group_id}`}
                  style={[styles.chip, selectedGroupId === g.group_id && styles.chipActive]}
                  onPress={() => { setSelectedGroupId(g.group_id); setToUser(''); }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, selectedGroupId === g.group_id && styles.chipTextActive]}>
                    {g.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* From */}
          {selectedGroup && (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>FROM</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {selectedGroup.members.map((m) => (
                  <TouchableOpacity
                    key={m.user_id}
                    testID={`from-user-${m.user_id}`}
                    style={[styles.chip, fromUser === m.user_id && styles.chipActive]}
                    onPress={() => setFromUser(m.user_id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.chipText, fromUser === m.user_id && styles.chipTextActive]}>
                      {m.user_id === user?.user_id ? 'You' : m.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* To */}
          {selectedGroup && (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>TO</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {selectedGroup.members.filter(m => m.user_id !== fromUser).map((m) => (
                  <TouchableOpacity
                    key={m.user_id}
                    testID={`to-user-${m.user_id}`}
                    style={[styles.chip, toUser === m.user_id && styles.chipActive]}
                    onPress={() => setToUser(m.user_id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.chipText, toUser === m.user_id && styles.chipTextActive]}>
                      {m.user_id === user?.user_id ? 'You' : m.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Currency */}
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>CURRENCY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {['USD', 'EUR', 'GBP', 'INR', 'JPY'].map((c) => (
                <TouchableOpacity
                  key={c}
                  testID={`settle-currency-${c}`}
                  style={[styles.chip, currency === c && styles.chipActive]}
                  onPress={() => setCurrency(c)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, currency === c && styles.chipTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Visual */}
          {fromUser && toUser && selectedGroup && (
            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <View style={styles.summaryAvatar}>
                  <Text style={styles.summaryAvatarText}>
                    {(selectedGroup.members.find(m => m.user_id === fromUser)?.name || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Feather name="arrow-right" size={24} color={Colors.secondary} />
                <View style={styles.summaryAvatar}>
                  <Text style={styles.summaryAvatarText}>
                    {(selectedGroup.members.find(m => m.user_id === toUser)?.name || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text style={styles.summaryText}>
                {selectedGroup.members.find(m => m.user_id === fromUser)?.user_id === user?.user_id
                  ? 'You'
                  : selectedGroup.members.find(m => m.user_id === fromUser)?.name}
                {' pays '}
                {selectedGroup.members.find(m => m.user_id === toUser)?.user_id === user?.user_id
                  ? 'You'
                  : selectedGroup.members.find(m => m.user_id === toUser)?.name}
              </Text>
              {amount ? (
                <Text style={styles.summaryAmount}>{currency} {parseFloat(amount || '0').toFixed(2)}</Text>
              ) : null}
            </View>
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
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.border,
    marginRight: Spacing.sm, backgroundColor: Colors.surface,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  chipTextActive: { color: Colors.textInverse },
  summaryCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.lg,
    padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.lg,
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08, shadowRadius: 12, elevation: 4,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md },
  summaryAvatar: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
  },
  summaryAvatarText: { fontSize: 24, fontWeight: '700', color: Colors.textPrimary },
  summaryText: { fontSize: 16, fontWeight: '500', color: Colors.textSecondary },
  summaryAmount: { fontSize: 32, fontWeight: '800', color: Colors.success, marginTop: Spacing.sm, fontVariant: ['tabular-nums'] },
});
