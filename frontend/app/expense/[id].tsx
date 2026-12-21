import {Alert} from '../../src/utils/dialog';
import ScreenState from '../../src/components/ScreenState';
import {useUiStyles, type Palette} from '../../src/context/AppearanceContext';
import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, TextInput, KeyboardAvoidingView, Platform, Image
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import { api } from '../../src/utils/api';
import { Spacing, BorderRadius, Shadows } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

const CATEGORY_ICONS: Record<string, string> = {
  'Food & Drink': 'coffee', 'Groceries': 'shopping-cart', 'Transportation': 'truck',
  'Entertainment': 'film', 'Shopping': 'shopping-bag', 'Utilities': 'zap',
  'Rent': 'home', 'Travel': 'map-pin', 'Healthcare': 'heart',
  'Education': 'book', 'Personal': 'user', 'Sports': 'activity',
  'Gifts': 'gift', 'Business': 'briefcase', 'Others': 'more-horizontal',
};

interface ExpenseDetail {
  expense_id: string;
  revision?: number;
  group_id: string;
  group_name: string;
  description: string;
  amount: number;
  currency: string;
  category: string;
  paid_by: string;
  paid_by_name: string;
  payments?: {user_id:string;amount:number;name:string}[];
  split_type: string;
  splits: { user_id: string; amount: number; name: string }[];
  notes: string;
  expense_date?: string;
  created_at: string;
}

export default function ExpenseDetailScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [receipt,setReceipt]=useState<string|null>(null);
  const [receiptBusy,setReceiptBusy]=useState(false);
  const [expense, setExpense] = useState<ExpenseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editPayments, setEditPayments] = useState<Record<string,string>>({});
  const [editSplits, setEditSplits] = useState<Record<string,string>>({});
  const [saving, setSaving] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [history,setHistory] = useState<any[]>([]);
  const [newComment, setNewComment] = useState('');
  const [addingComment, setAddingComment] = useState(false);


  const fetchExpense = useCallback(async () => {
    try {
      const [data, cmts, revisions] = await Promise.all([
        api.get(`/api/expenses/${id}`),
        api.get(`/api/expenses/${id}/comments`),
        api.get(`/api/expenses/${id}/history`),
      ]);
      setExpense(data);
      api.get('/api/expenses/'+id+'/receipt').then(r=>setReceipt('data:'+r.mime+';base64,'+r.image_base64)).catch(()=>setReceipt(null));
      setComments(cmts);
      setHistory(revisions);
      setEditDesc(data.description);
      setEditAmount(data.amount.toString());
      setEditNotes(data.notes || '');
      setEditPayments(Object.fromEntries((data.payments || []).map((p:any)=>[p.user_id,String(p.amount)])));
      setEditSplits(Object.fromEntries(data.splits.map((p:any)=>[p.user_id,String(p.amount)])));
    } catch (e) {
      console.error('Fetch expense error:', e);
    } finally {
      setLoading(false);
    }
  }, [id]);
  useFocusEffect(useCallback(()=>{void fetchExpense();},[fetchExpense]));

  const handleSave = async () => {
    if (!editDesc.trim() || !editAmount || parseFloat(editAmount) <= 0) {
      Alert.alert('Error', 'Enter valid description and amount');
      return;
    }
    setSaving(true);
    try {
      await api.put(`/api/expenses/${id}`, {
        revision: expense?.revision || 0,
        description: editDesc.trim(),
        amount: parseFloat(editAmount),
        notes: editNotes,
        ...(expense && (expense.payments?.length || 0) > 1 ? {payments: expense.payments!.map(p=>({user_id:p.user_id,amount:Number(editPayments[p.user_id])}))} : {}),
        ...(expense?.split_type === 'exact' ? {splits:expense.splits.map(p=>({user_id:p.user_id,amount:Number(editSplits[p.user_id])}))}: {}),
      });
      await fetchExpense();
      setEditing(false);
    } catch {
      Alert.alert('Error', 'Failed to update expense');
    } finally {
      setSaving(false);
    }
  };

  async function attachReceipt(){
    if(receiptBusy)return;setReceiptBusy(true);
    try{
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();if(!permission.granted)throw new Error('Photo access is required');
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],base64:true,quality:0.4});
      if(result.canceled)return;
      const encoded=result.assets[0]?.base64;if(!encoded||encoded.length>2800000)throw new Error('Choose a JPEG or PNG image under 2 MB');
      await api.put('/api/expenses/'+id+'/receipt',{image_base64:encoded});const saved=await api.get('/api/expenses/'+id+'/receipt');setReceipt('data:'+saved.mime+';base64,'+saved.image_base64);
    }catch(e:any){Alert.alert('Receipt attachment failed',e.message);}finally{setReceiptBusy(false);}
  }
  async function removeReceipt(){try{await api.delete('/api/expenses/'+id+'/receipt');setReceipt(null);}catch(e:any){Alert.alert('Unable to remove receipt',e.message);}}
  const handleDelete = () => {
    Alert.alert('Delete Expense', 'You can restore this expense from group transaction history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/expenses/${id}`);
            router.back();
          } catch {
            Alert.alert('Error', 'Failed to delete');
          }
        }
      }
    ]);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
    });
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

  if (!expense) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ScreenState kind="error" title="Expense unavailable" message="The item may be unavailable or your connection may have failed." actionLabel="Retry" onAction={fetchExpense}/><TouchableOpacity accessibilityRole="button" onPress={()=>router.back()} style={{padding:14}}><Text style={{color:Colors.primary,fontWeight:'600'}}>Go back</Text></TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const myShare = expense.splits.find(s=>s.user_id===user?.user_id)?.amount ?? 0;
  const paid = expense.payments?.length
    ? expense.payments.find(p=>p.user_id===user?.user_id)?.amount ?? 0
    : expense.paid_by===user?.user_id ? expense.amount : 0;
  const net = Math.round(paid*100)-Math.round(myShare*100);
  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={{width:44,height:44,alignItems:"center",justifyContent:"center"}} testID="back-from-expense" onPress={() => router.back()}>
            <Feather name="arrow-left" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Expense Detail</Text>
          {editing ? (
            <TouchableOpacity testID="save-expense-edit" onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator size="small" color={Colors.success} /> : (
                <Text style={styles.saveText}>Save</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Edit expense" style={{width:44,height:44,alignItems:"center",justifyContent:"center"}} testID="edit-expense-btn" onPress={() => router.push({pathname:'/add-expense',params:{editId:id}})}>
              <Feather name="edit-2" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Category Icon & Amount */}
          <View style={styles.topSection}>
            <View style={styles.categoryIconLarge}>
              <Feather
                name={(CATEGORY_ICONS[expense.category] || 'more-horizontal') as any}
                size={28}
                color={Colors.textPrimary}
              />
            </View>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>{expense.category}</Text>
            </View>
            {editing ? (
              <TextInput
                testID="edit-expense-amount"
                style={styles.editAmountInput}
                value={editAmount}
                onChangeText={setEditAmount}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
            ) : (
              <Text style={styles.amountText}>
                {expense.currency} {expense.amount.toFixed(2)}
              </Text>
            )}
            {editing ? (
              <TextInput
                testID="edit-expense-desc"
                style={styles.editDescInput}
                value={editDesc}
                onChangeText={setEditDesc}
                placeholder="Description"
              />
            ) : (
              <Text style={styles.descriptionText}>{expense.description}</Text>
            )}
          </View>

          <View style={{backgroundColor:net<0?Colors.dangerLight:Colors.successLight,padding:16,borderRadius:16,marginBottom:12,gap:6}}>
            <Text style={{fontWeight:'700',fontSize:17,color:net<0?Colors.danger:Colors.success}}>
              {net===0?'No net balance on this expense':(net>0?'You lent ':'You borrowed ')+expense.currency+' '+(Math.abs(net)/100).toFixed(2)}
            </Text>
            <Text style={{color:Colors.textPrimary}}>You paid {paid.toFixed(2)} · Your share {myShare.toFixed(2)}</Text>
          </View>
          {/* Info Cards */}
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Group</Text>
              <Text style={styles.infoValue}>{expense.group_name}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Paid by</Text>
              <Text style={styles.infoValue}>
                {(expense.payments?.length || 0) > 1 ? 'Multiple payers' : expense.paid_by === user?.user_id ? 'You' : expense.paid_by_name}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Split type</Text>
              <Text style={[styles.infoValue, { textTransform: 'capitalize' }]}>{expense.split_type}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Date</Text>
              <Text style={styles.infoValue}>{formatDate(expense.expense_date ? expense.expense_date+'T12:00:00' : expense.created_at)}</Text>
            </View>
          </View>

          {(expense.payments?.length || 0) > 1 && <View style={styles.section}><Text style={styles.sectionTitle}>PAYER CONTRIBUTIONS</Text>
            {expense.payments!.map(p => <View key={p.user_id} style={styles.splitRow}><Text style={styles.splitName}>{p.name}</Text>
            {editing ? <TextInput accessibilityLabel={'Contribution by '+p.name} style={styles.editDescInput} keyboardType="decimal-pad" value={editPayments[p.user_id]} onChangeText={v=>setEditPayments(old=>({...old,[p.user_id]:v}))}/> : <Text style={styles.splitAmount}>{expense.currency} {p.amount.toFixed(2)}</Text>}</View>)}
          </View>}
          {/* Split Details */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SPLIT BREAKDOWN</Text>
            {expense.splits.map((split, idx) => (
              <View key={idx} style={styles.splitRow}>
                <View style={styles.splitAvatar}>
                  <Text style={styles.splitAvatarText}>{split.name.charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={styles.splitName}>
                  {split.user_id === user?.user_id ? 'You' : split.name}
                </Text>
                {editing && expense.split_type === 'exact' ? <TextInput accessibilityLabel={'Share for '+split.name} style={styles.editDescInput} keyboardType="decimal-pad" value={editSplits[split.user_id]} onChangeText={v=>setEditSplits(old=>({...old,[split.user_id]:v}))}/> : <Text style={styles.splitAmount}>{expense.currency} {split.amount.toFixed(2)}</Text>}
              </View>
            ))}
          </View>

          {/* Notes */}
          {(editing || expense.notes) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>NOTES</Text>
              {editing ? (
                <TextInput
                  testID="edit-expense-notes"
                  style={styles.notesInput}
                  value={editNotes}
                  onChangeText={setEditNotes}
                  placeholder="Add a note..."
                  placeholderTextColor={Colors.secondary}
                  multiline
                />
              ) : (
                <Text style={styles.notesText}>{expense.notes || 'No notes'}</Text>
              )}
            </View>
          )}

          {history.length > 0 && <View style={styles.section}><Text style={styles.sectionTitle}>CHANGE HISTORY</Text>
            {history.map((event,index)=><View key={index} style={{paddingVertical:10,borderBottomWidth:1,borderColor:Colors.border}}><Text style={{color:Colors.textPrimary,fontWeight:'600'}}>{event.user_name} · {event.action}</Text><Text style={{color:Colors.textSecondary}}>{new Date(event.at).toLocaleString()}</Text><Text style={{color:Colors.textSecondary}}>Previous amount: {event.before.currency} {event.before.amount}</Text></View>)}
          </View>}
          <View style={styles.section}><Text style={styles.sectionTitle}>RECEIPT ATTACHMENT</Text>
            {receipt?<Image source={{uri:receipt}} style={{width:'100%',height:260,borderRadius:12}} resizeMode="contain"/>:<Text style={styles.notesText}>No receipt attached.</Text>}
            <TouchableOpacity disabled={receiptBusy} onPress={attachReceipt} style={{padding:12}}><Text style={{color:Colors.primaryDark,fontWeight:'700'}}>{receiptBusy?'Uploading…':receipt?'Replace receipt':'Attach receipt image'}</Text></TouchableOpacity>
            {receipt&&<TouchableOpacity onPress={()=>Alert.alert('Remove receipt?','The attachment will be deleted.',[{text:'Cancel'},{text:'Remove',style:'destructive',onPress:removeReceipt}])}><Text style={{color:Colors.danger}}>Remove receipt</Text></TouchableOpacity>}
          </View>
          {/* Comments Section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>COMMENTS ({comments.length})</Text>
            {comments.map((comment) => (
              <View key={comment.comment_id} style={styles.commentRow}>
                <View style={styles.commentAvatar}>
                  <Text style={styles.commentAvatarText}>{comment.user_name?.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={styles.commentContent}>
                  <Text style={styles.commentName}>{comment.user_name}</Text>
                  <Text style={styles.commentText}>{comment.text}</Text>
                </View>
              </View>
            ))}
            <View style={styles.commentInputRow}>
              <TextInput
                testID="comment-input"
                style={styles.commentInput}
                placeholder="Add a comment..."
                placeholderTextColor={Colors.secondary}
                value={newComment}
                onChangeText={setNewComment}
              />
              <TouchableOpacity
                accessibilityRole="button" accessibilityLabel="Send comment" testID="send-comment-btn"
                style={styles.sendCommentBtn}
                onPress={async () => {
                  if (!newComment.trim()) return;
                  setAddingComment(true);
                  try {
                    await api.post(`/api/expenses/${id}/comments`, { text: newComment.trim() });
                    setNewComment('');
                    const cmts = await api.get(`/api/expenses/${id}/comments`);
                    setComments(cmts);
                  } catch {
                    Alert.alert('Could not update comments', 'Refresh the expense to check whether the comment was saved.');
                  } finally {
                    setAddingComment(false);
                  }
                }}
                disabled={addingComment || !newComment.trim()}
              >
                {addingComment ? (
                  <ActivityIndicator size="small" color={Colors.textInverse} />
                ) : (
                  <Feather name="send" size={16} color={Colors.textInverse} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Delete Button */}
          <TouchableOpacity
            testID="delete-expense-btn"
            style={styles.deleteBtn}
            onPress={handleDelete}
            activeOpacity={0.7}
          >
            <Feather name="trash-2" size={18} color={Colors.danger} />
            <Text style={styles.deleteBtnText}>Delete Expense</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', paddingHorizontal:20 },
  errorText: { fontSize: 16, color: Colors.textSecondary },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  saveText: { fontSize: 16, fontWeight: '700', color: Colors.success },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  topSection: { alignItems: 'center', paddingVertical: Spacing.xl },
  categoryIconLarge: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginBottom: Spacing.md,
  },
  categoryBadge: {
    backgroundColor: Colors.successLight, paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs, borderRadius: BorderRadius.pill, marginBottom: Spacing.md,
  },
  categoryBadgeText: { fontSize: 13, fontWeight: '600', color: Colors.success },
  amountText: {
    fontSize: 40, fontWeight: '800', color: Colors.textPrimary,
    fontVariant: ['tabular-nums'], letterSpacing: -1.5,
  },
  descriptionText: { fontSize: 18, fontWeight: '500', color: Colors.textSecondary, marginTop: Spacing.xs },
  editAmountInput: {
    fontSize: 40, fontWeight: '800', color: Colors.textPrimary, textAlign: 'center',
    borderBottomWidth: 2, borderBottomColor: Colors.primary, paddingBottom: 4,
    fontVariant: ['tabular-nums'], letterSpacing: -1.5,
  },
  editDescInput: {
    fontSize: 18, fontWeight: '500', color: Colors.textPrimary, textAlign: 'center',
    borderBottomWidth: 1, borderBottomColor: Colors.border, paddingBottom: 4,
    marginTop: Spacing.sm, minWidth: 200,
  },
  infoCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.lg, ...Shadows.sm,
  },
  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  infoLabel: { fontSize: 14, color: Colors.textSecondary },
  infoValue: { flex:1,marginLeft:8,textAlign:'right',fontSize: 15, fontWeight: '600', color: Colors.textPrimary },
  section: { marginBottom: Spacing.lg },
  sectionTitle: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  splitRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  splitAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  splitAvatarText: { fontSize: 14, fontWeight: '700', color: Colors.textPrimary },
  splitName: { flex: 1, fontSize: 15, fontWeight: '500', color: Colors.textPrimary },
  splitAmount: { maxWidth:'48%',marginLeft:8,fontSize: 15, fontWeight: '700', color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  notesInput: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, padding: Spacing.md,
    fontSize: 15, color: Colors.textPrimary, minHeight: 80,
    textAlignVertical: 'top',
  },
  notesText: { fontSize: 15, color: Colors.textPrimary, lineHeight: 22 },
  deleteBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, paddingVertical: Spacing.md, marginTop: Spacing.lg,
  },
  deleteBtnText: { fontSize: 16, fontWeight: '600', color: Colors.danger },
  commentRow: {
    flexDirection: 'row', paddingVertical: Spacing.sm,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  commentAvatar: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.sm,
  },
  commentAvatarText: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary },
  commentContent: { flex: 1 },
  commentName: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  commentText: { fontSize: 14, color: Colors.textPrimary, marginTop: 2, lineHeight: 20 },
  commentInputRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  commentInput: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: BorderRadius.pill,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.md,
    fontSize: 14, color: Colors.textPrimary, minHeight: 44,
  },
  sendCommentBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
  },
});
