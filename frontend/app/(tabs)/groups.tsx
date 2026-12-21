import {Alert} from '../../src/utils/dialog';
import ScreenState from '../../src/components/ScreenState';
import {useUiStyles, type Palette} from '../../src/context/AppearanceContext';
import {MotionTouchable as TouchableOpacity} from '../../src/components/Motion';
import React, { useState, useCallback } from 'react';
import {
  View, Text,  StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl, TextInput, Modal
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import {useAuth} from '../../src/context/AuthContext';
import {cacheGroups,cachedGroups} from '../../src/utils/offline';
import { api } from '../../src/utils/api';
import { Spacing, BorderRadius, Shadows, getAvatarColor, getInitials } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Group } from '../../src/types';
import ContactPicker from '../../src/components/ContactPicker';

interface MemberToAdd {
  name: string;
  identifier: string;
  type: 'phone' | 'email';
}

export default function GroupsScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const router = useRouter();
  const {user,offline}=useAuth();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [query,setQuery]=useState('');
  const [fetchError,setFetchError]=useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [membersToAdd, setMembersToAdd] = useState<MemberToAdd[]>([]);
  const [creating, setCreating] = useState(false);

  const fetchGroups = useCallback(async () => {
    try {
      const data = await api.get('/api/groups');
      if(user)void cacheGroups(user.user_id,data.filter((g:Group)=>!g.archived)).catch(()=>{});
      setGroups(data.filter((group: Group) => group.kind !== 'friend'));
      setFetchError(false);
    } catch {
      setFetchError(true);
      if(user){const cached=await cachedGroups(user.user_id).catch(()=>[]);setGroups(cached.filter(g=>g.kind!=='friend'));}
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      fetchGroups();
    }, [fetchGroups])
  );

  const handleContactSelect = (contact: { name: string; identifier: string; type: 'phone' | 'email' }) => {
    // Check if already added
    if (membersToAdd.some(m => m.identifier === contact.identifier)) {
      Alert.alert('Already Added', 'This contact has already been added');
      return;
    }
    setMembersToAdd([...membersToAdd, contact]);
    setShowContactPicker(false);
  };

  const removeMember = (index: number) => {
    setMembersToAdd(membersToAdd.filter((_, i) => i !== index));
  };

  const createGroup = async () => {
    if (!newGroupName.trim()) {
      Alert.alert('Error', 'Enter a group name');
      return;
    }
    setCreating(true);
    try {
      // Convert membersToAdd to the format expected by the API
      const memberIdentifiers = membersToAdd.map(m => m.identifier);
      await api.post('/api/groups', { 
        name: newGroupName, 
        member_identifiers: memberIdentifiers 
      });
      setShowCreate(false);
      setNewGroupName('');
      setMembersToAdd([]);
      fetchGroups();
    } catch {
      Alert.alert('Error', 'Failed to create group');
    } finally {
      setCreating(false);
    }
  };

  const formatBalance = (amount: number, currency = 'USD') => {
    if (amount > 0) return `+${currency} ${amount.toFixed(2)}`;
    if (amount < 0) return `-${currency} ${Math.abs(amount).toFixed(2)}`;
    return 'Settled';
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchGroups(); }} tintColor={Colors.primary} />}
      >
        <View style={styles.header}>
          <Text style={[styles.title,{flex:1}]}>Groups</Text>
          <TouchableOpacity testID="overview-btn" accessibilityRole="button" accessibilityLabel="Open overview"
            style={{minHeight:44,paddingHorizontal:14,justifyContent:'center'}} onPress={()=>router.push('/(tabs)/overview')}>
            <Text style={{color:Colors.primary,fontWeight:'700'}}>Overview</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button" accessibilityLabel="Create group" testID="create-group-btn"
            style={styles.addBtn}
            onPress={() => setShowCreate(true)}
            activeOpacity={0.7}
          >
            <Feather name="plus" size={22} color={Colors.textInverse} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/join' as any)} style={{padding: 12, marginBottom: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: 12}}>
          <Text style={{color: Colors.primary, fontWeight: '600'}}>Join with invitation link or code</Text>
        </TouchableOpacity>
        {!!groups.length&&<View style={{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:Colors.surface,borderWidth:1,borderColor:Colors.border,borderRadius:12,paddingHorizontal:12,marginBottom:12}}><Feather name="search" size={18} color={Colors.secondary}/><TextInput accessibilityLabel="Search groups" placeholder="Search groups" placeholderTextColor={Colors.secondary} value={query} onChangeText={setQuery} style={{flex:1,minHeight:44,color:Colors.textPrimary}}/></View>}
        {fetchError&&<ScreenState kind="error" title={groups.length?'Showing cached groups':'Unable to load groups'} message="Check your connection and refresh." actionLabel="Retry" onAction={fetchGroups}/>}
        {groups.length === 0 ? (!fetchError&&
          <ScreenState kind="empty" icon="users" title="No groups yet" message="Create a group to start splitting expenses." actionLabel="Create group" actionTestID="empty-create-group-btn" onAction={()=>setShowCreate(true)}/>
        ) : (
          groups.filter(group=>group.name.toLowerCase().includes(query.trim().toLowerCase())).map((group) => (
            <TouchableOpacity
              key={group.group_id}
              testID={`group-card-${group.group_id}`}
              style={styles.groupCard}
              onPress={() => router.push(`/group/${group.group_id}`)}
              activeOpacity={0.7}
            >
              <View style={styles.groupIcon}>
                <Text style={styles.groupIconText}>
                  {group.name.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.groupInfo}>
                <Text style={styles.groupName}>{group.name}</Text>
                <Text style={styles.groupMembers}>
                  {group.members.length} member{group.members.length !== 1 ? 's' : ''}
                </Text>
              </View>
              <View>
                {(group.your_balances || []).length ? group.your_balances!.map(b => <Text key={b.currency} style={[styles.groupBalance, {color:b.balance > 0 ? Colors.success : Colors.danger}]}>{formatBalance(b.balance, b.currency)}</Text>) : <Text style={styles.groupBalance}>{offline?'Balance unavailable':'Settled'}</Text>}
              </View>
            </TouchableOpacity>
          ))
        )}
        {groups.length>0&&groups.every(group=>!group.name.toLowerCase().includes(query.trim().toLowerCase()))&&<Text style={{textAlign:'center',padding:20,color:Colors.textSecondary}}>No matching groups.</Text>}
      </ScrollView>

      {/* Create Group Modal */}
      <Modal visible={showCreate} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity testID="cancel-create-group" onPress={() => setShowCreate(false)}>
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>New Group</Text>
            <TouchableOpacity testID="save-group-btn" onPress={createGroup} disabled={creating}>
              {creating ? (
                <ActivityIndicator size="small" color={Colors.success} />
              ) : (
                <Text style={styles.modalSave}>Create</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            <Text style={styles.fieldLabel}>GROUP NAME</Text>
            <TextInput
              testID="group-name-input"
              style={styles.textInput}
              placeholder="e.g., Trip to Paris"
              placeholderTextColor={Colors.secondary}
              value={newGroupName}
              onChangeText={setNewGroupName}
            />

            <Text style={[styles.fieldLabel, { marginTop: Spacing.lg }]}>ADD MEMBERS</Text>
            <TouchableOpacity
              testID="open-contact-picker"
              style={styles.contactPickerBtn}
              onPress={() => setShowContactPicker(true)}
              activeOpacity={0.7}
            >
              <Feather name="user-plus" size={20} color={Colors.primary} />
              <Text style={styles.contactPickerText}>Add from contacts or by phone/email</Text>
              <Feather name="chevron-right" size={20} color={Colors.secondary} />
            </TouchableOpacity>

            {membersToAdd.map((member, idx) => {
              const avatarColor = getAvatarColor(member.identifier);
              return (
                <View key={idx} style={styles.memberChip}>
                  <View style={[styles.memberAvatar, { backgroundColor: avatarColor }]}>
                    <Text style={styles.memberAvatarText}>
                      {member.name ? getInitials(member.name) : (member.type === 'phone' ? '#' : '@')}
                    </Text>
                  </View>
                  <View style={styles.memberInfo}>
                    {member.name && <Text style={styles.memberName}>{member.name}</Text>}
                    <Text style={styles.memberIdentifier}>
                      <Feather name={member.type === 'phone' ? 'phone' : 'mail'} size={12} color={Colors.secondary} />
                      {' '}{member.identifier}
                    </Text>
                  </View>
                  <TouchableOpacity
                    testID={`remove-member-${idx}`}
                    style={styles.removeMemberBtn}
                    onPress={() => removeMember(idx)}
                  >
                    <Feather name="x" size={18} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Contact Picker Modal */}
      <Modal visible={showContactPicker} animationType="slide" presentationStyle="pageSheet">
        <ContactPicker
          visible={showContactPicker}
          onSelectContact={handleContactSelect}
          onClose={() => setShowContactPicker(false)}
        />
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: Spacing.md, paddingBottom: Spacing.lg,
  },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -1 },
  addBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
  },
  emptyState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs, textAlign: 'center' },
  emptyBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, marginTop: Spacing.lg,
  },
  emptyBtnText: { color: Colors.textInverse, fontSize: 15, fontWeight: '600' },
  groupCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  groupIcon: {
    width: 48, height: 48, borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center',
    marginRight: Spacing.md,
  },
  groupIconText: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary },
  groupInfo: { flex: 1 },
  groupName: { fontSize: 17, fontWeight: '600', color: Colors.textPrimary },
  groupMembers: { fontSize: 14, color: Colors.textSecondary, marginTop: 2 },
  groupBalance: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  modalContainer: { flex: 1, backgroundColor: Colors.background },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  modalCancel: { fontSize: 16, color: Colors.secondary },
  modalTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  modalSave: { fontSize: 16, fontWeight: '700', color: Colors.success },
  modalBody: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  fieldLabel: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.sm,
  },
  textInput: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.border, minHeight: 56,
    paddingHorizontal: Spacing.md, fontSize: 16, color: Colors.textPrimary,
  },
  memberInputRow: { flexDirection: 'row', gap: Spacing.sm },
  addMemberBtn: {
    width: 56, height: 56, borderRadius: BorderRadius.md,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
  },
  memberChip: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginTop: Spacing.sm,
    borderWidth: 1, borderColor: Colors.border,
  },
  memberChipText: { fontSize: 15, color: Colors.textPrimary },
  contactPickerBtn: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border,
    gap: Spacing.sm,
  },
  contactPickerText: { flex: 1, fontSize: 15, color: Colors.textPrimary },
  memberAvatar: {
    width: 40, height: 40, borderRadius: 20,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md,
  },
  memberAvatarText: { fontSize: 14, fontWeight: '700', color: '#10271F' },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontWeight: '600', color: Colors.textPrimary },
  memberIdentifier: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  removeMemberBtn: { padding: Spacing.sm },
});
