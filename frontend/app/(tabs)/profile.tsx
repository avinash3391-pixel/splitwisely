import {useUiStyles, useAppearance, type Palette} from '../../src/context/AppearanceContext';
import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  TextInput, Alert, ActivityIndicator, Image
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';
import CurrencyPicker from '../../src/components/CurrencyPicker';
import { api } from '../../src/utils/api';
import { Colors, Spacing, BorderRadius, Shadows, getAvatarColor } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

const CURRENCIES = [
  { code: 'USD', symbol: '$' }, { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' }, { code: 'INR', symbol: '₹' },
  { code: 'JPY', symbol: '¥' }, { code: 'CAD', symbol: 'C$' },
  { code: 'AUD', symbol: 'A$' },
];

export default function ProfileScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const {preference,setPreference}=useAppearance();
  const { user, logout, refreshUser } = useAuth();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [currency, setCurrency] = useState(user?.default_currency || 'USD');
  const [saving, setSaving] = useState(false);
  const [uploadingPicture, setUploadingPicture] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/api/users/profile', { name, default_currency: currency });
      await refreshUser();
      setEditing(false);
      Alert.alert('Success', 'Profile updated');
    } catch (e) {
      Alert.alert('Error', 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handlePickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Please allow access to your photos to change your profile picture.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });

      if (!result.canceled && result.assets[0]) {
        setUploadingPicture(true);
        const base64Image = `data:image/jpeg;base64,${result.assets[0].base64}`;
        await api.put('/api/users/profile', { picture: base64Image });
        await refreshUser();
        Alert.alert('Success', 'Profile picture updated');
      }
    } catch (e) {
      console.error('Image pick error:', e);
      Alert.alert('Error', 'Failed to update profile picture');
    } finally {
      setUploadingPicture(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await logout();
          } catch (e) {
            console.error('Logout error:', e);
          }
          // Navigation is handled by the tabs layout when user becomes null
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>Account</Text>

        {/* Avatar */}
        <View style={styles.avatarSection}>
          <TouchableOpacity onPress={handlePickImage} disabled={uploadingPicture}>
            <View style={styles.avatarContainer}>
              {user?.picture ? (
                <Image source={{ uri: user.picture }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: getAvatarColor(user?.user_id || 'default') }]}>
                  <Text style={styles.avatarText}>
                    {(user?.name || 'U').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              {uploadingPicture ? (
                <View style={styles.avatarOverlay}>
                  <ActivityIndicator color={Colors.textInverse} />
                </View>
              ) : (
                <View style={styles.editBadge}>
                  <Feather name="camera" size={14} color={Colors.textInverse} />
                </View>
              )}
            </View>
          </TouchableOpacity>
          <Text style={styles.userName}>{user?.name}</Text>
          <Text style={styles.userEmail}>{user?.email || user?.phone_number}</Text>
        </View>

        {/* Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SETTINGS</Text>
        <View style={{padding:16,marginTop:12,marginBottom:16,gap:10,borderRadius:14,borderWidth:1,borderColor:Colors.border,backgroundColor:Colors.surface}}>
          <Text style={{fontSize:15,fontWeight:'700',color:Colors.textPrimary}}>Appearance</Text>
          <View style={{flexDirection:'row',gap:8}}>
            {(['system','light','dark'] as const).map(v=><TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{selected:preference===v}} onPress={()=>setPreference(v)} style={{flex:1,minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:10,borderWidth:1,borderColor:preference===v?Colors.primary:Colors.border,backgroundColor:preference===v?Colors.primaryLight:Colors.surface}}><Text style={{color:Colors.textPrimary,fontWeight:'600',textTransform:'capitalize'}}>{v}</Text></TouchableOpacity>)}
          </View>
        </View>

          <View style={styles.settingCard}>
            <View style={styles.settingRow}>
              <Feather name="user" size={20} color={Colors.secondary} />
              <Text style={styles.settingLabel}>Display Name</Text>
            </View>
            {editing ? (
              <TextInput
                testID="edit-name-input"
                style={styles.settingInput}
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                placeholderTextColor={Colors.secondary}
              />
            ) : (
              <Text style={styles.settingValue}>{user?.name}</Text>
            )}
          </View>

          <View style={styles.settingCard}>
            <View style={styles.settingRow}>
              <Feather name="dollar-sign" size={20} color={Colors.secondary} />
              <Text style={styles.settingLabel}>Default Currency</Text>
            </View>
            {editing ? (
              <CurrencyPicker value={currency} onChange={setCurrency}/>
            ) : (
              <Text style={styles.settingValue}>{user?.default_currency || 'USD'}</Text>
            )}
          </View>
        </View>

        <TouchableOpacity onPress={()=>router.push('/account-settings' as any)} style={styles.settingCard}><Text style={styles.settingLabel}>Privacy, preferences & data export</Text></TouchableOpacity>
        {/* Actions */}
        {editing ? (
          <View style={styles.editActions}>
            <TouchableOpacity
              testID="cancel-edit-btn"
              style={styles.secondaryBtn}
              onPress={() => { setEditing(false); setName(user?.name || ''); setCurrency(user?.default_currency || 'USD'); }}
              activeOpacity={0.7}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="save-profile-btn"
              style={styles.primaryBtn}
              onPress={handleSave}
              disabled={saving}
              activeOpacity={0.7}
            >
              {saving ? (
                <ActivityIndicator color={Colors.textInverse} />
              ) : (
                <Text style={styles.primaryBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            testID="edit-profile-btn"
            style={styles.editBtn}
            onPress={() => setEditing(true)}
            activeOpacity={0.7}
          >
            <Feather name="edit-2" size={18} color={Colors.primary} />
            <Text style={styles.editBtnText}>Edit Profile</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          testID="logout-btn"
          style={styles.logoutBtn}
          onPress={handleLogout}
          activeOpacity={0.7}
        >
          <Feather name="log-out" size={20} color={Colors.danger} />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={styles.version}>Splitwisely v1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  title: {
    fontSize: 28, fontWeight: '800', color: Colors.textPrimary,
    letterSpacing: -1, paddingTop: Spacing.md, paddingBottom: Spacing.lg,
  },
  avatarSection: { alignItems: 'center', marginBottom: Spacing.xl },
  avatarContainer: { position: 'relative', marginBottom: Spacing.md, overflow: 'visible' },
  avatar: {
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
  },
  avatarImage: { width: 100, height: 100, borderRadius: 50 },
  avatarText: { fontSize: 40, fontWeight: '800', color: Colors.textInverse },
  avatarOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 50,
    justifyContent: 'center', alignItems: 'center',
  },
  editBadge: {
    position: 'absolute', bottom: 4, right: 4,
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: Colors.primary, justifyContent: 'center', alignItems: 'center',
    borderWidth: 3, borderColor: Colors.background,
    zIndex: 10,
  },
  userName: { fontSize: 22, fontWeight: '700', color: Colors.textPrimary },
  userEmail: { fontSize: 15, color: Colors.textSecondary, marginTop: Spacing.xs },
  section: { marginBottom: Spacing.lg },
  sectionTitle: {
    fontSize: 12, fontWeight: '600', color: Colors.textSecondary,
    letterSpacing: 1, marginBottom: Spacing.md,
  },
  settingCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.sm,
  },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  settingLabel: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  settingValue: { fontSize: 16, fontWeight: '500', color: Colors.textPrimary, paddingLeft: 28 },
  settingInput: {
    backgroundColor: Colors.background, borderRadius: BorderRadius.sm,
    padding: Spacing.md, fontSize: 16, color: Colors.textPrimary,
    borderWidth: 1, borderColor: Colors.border,
  },
  currencyRow: { marginTop: Spacing.xs },
  currencyChip: {
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.border,
    marginRight: Spacing.sm, backgroundColor: Colors.surface,
  },
  currencyChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  currencyChipText: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  currencyChipTextActive: { color: Colors.textInverse },
  editActions: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  secondaryBtn: {
    flex: 1, borderRadius: BorderRadius.pill, minHeight: 52,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface,
  },
  secondaryBtnText: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  primaryBtn: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 52, justifyContent: 'center', alignItems: 'center',
  },
  primaryBtnText: { color: Colors.textInverse, fontSize: 16, fontWeight: '600' },
  editBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, backgroundColor: Colors.surface, borderRadius: BorderRadius.pill,
    minHeight: 52, borderWidth: 1, borderColor: Colors.border, marginBottom: Spacing.lg,
  },
  editBtnText: { fontSize: 16, fontWeight: '600', color: Colors.textPrimary },
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, paddingVertical: Spacing.md, marginTop: Spacing.md,
  },
  logoutText: { fontSize: 16, fontWeight: '600', color: Colors.danger },
  version: { textAlign: 'center', fontSize: 13, color: Colors.textSecondary, marginTop: Spacing.xl },
});
