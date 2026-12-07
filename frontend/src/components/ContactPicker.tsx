import {useUiStyles, type Palette} from '../context/AppearanceContext';
import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  FlatList, ActivityIndicator, Alert, Platform
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import { Colors, Spacing, BorderRadius, getAvatarColor, getInitials } from '../utils/colors';
import { Contact } from '../types';

interface ContactPickerProps {
  onSelectContact: (contact: { name: string; identifier: string; type: 'phone' | 'email' }) => void;
  onClose: () => void;
  visible: boolean;
}

export default function ContactPicker({ onSelectContact, onClose, visible }: ContactPickerProps) {
  const {Colors,styles}=useUiStyles(makeStyles);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [filteredContacts, setFilteredContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [manualEntry, setManualEntry] = useState('');
  const [showManualEntry, setShowManualEntry] = useState(false);

  useEffect(() => {
    if (visible) {
      loadContacts();
    }
  }, [visible]);

  useEffect(() => {
    if (search) {
      const filtered = contacts.filter(
        (c) =>
          c.name?.toLowerCase().includes(search.toLowerCase()) ||
          c.phoneNumbers?.some((p) => p.number.includes(search)) ||
          c.emails?.some((e) => e.email.toLowerCase().includes(search.toLowerCase()))
      );
      setFilteredContacts(filtered);
    } else {
      setFilteredContacts(contacts);
    }
  }, [search, contacts]);

  const loadContacts = async () => {
    setLoading(true);
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        setPermissionDenied(true);
        setLoading(false);
        return;
      }

      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers, Contacts.Fields.Emails],
      });

      const validContacts = data
        .filter((c) => c.name && (c.phoneNumbers?.length || c.emails?.length))
        .map((c) => ({
          id: c.id || Math.random().toString(),
          name: c.name || 'Unknown',
          phoneNumbers: c.phoneNumbers?.map((p) => ({ number: p.number || '', label: p.label })),
          emails: c.emails?.map((e) => ({ email: e.email || '', label: e.label })),
        }));

      setContacts(validContacts);
      setFilteredContacts(validContacts);
    } catch (error) {
      console.error('Error loading contacts:', error);
      Alert.alert('Error', 'Failed to load contacts');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPhone = (contact: Contact, phone: string) => {
    onSelectContact({
      name: contact.name,
      identifier: phone.replace(/\s/g, ''),
      type: 'phone',
    });
  };

  const handleSelectEmail = (contact: Contact, email: string) => {
    onSelectContact({
      name: contact.name,
      identifier: email.toLowerCase(),
      type: 'email',
    });
  };

  const handleManualAdd = () => {
    const entry = manualEntry.trim();
    if (!entry) {
      Alert.alert('Error', 'Please enter an email or phone number');
      return;
    }

    const isEmail = entry.includes('@');
    const isPhone = entry.startsWith('+') || /^\d{6,}$/.test(entry.replace(/\D/g, ''));

    if (!isEmail && !isPhone) {
      Alert.alert('Error', 'Please enter a valid email or phone number');
      return;
    }

    onSelectContact({
      name: '',
      identifier: isEmail ? entry.toLowerCase() : entry.replace(/\D/g, ''),
      type: isEmail ? 'email' : 'phone',
    });
    setManualEntry('');
    setShowManualEntry(false);
  };

  const renderContact = ({ item }: { item: Contact }) => {
    const avatarColor = getAvatarColor(item.id);
    const initials = getInitials(item.name);

    return (
      <View style={styles.contactItem}>
        <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.contactInfo}>
          <Text style={styles.contactName}>{item.name}</Text>
          <View style={styles.contactActions}>
            {item.phoneNumbers?.map((phone, idx) => (
              <TouchableOpacity
                key={`phone-${idx}`}
                style={styles.contactAction}
                onPress={() => handleSelectPhone(item, phone.number)}
              >
                <Feather name="phone" size={14} color={Colors.primary} />
                <Text style={styles.contactActionText} numberOfLines={1}>
                  {phone.number}
                </Text>
              </TouchableOpacity>
            ))}
            {item.emails?.map((email, idx) => (
              <TouchableOpacity
                key={`email-${idx}`}
                style={styles.contactAction}
                onPress={() => handleSelectEmail(item, email.email)}
              >
                <Feather name="mail" size={14} color={Colors.purple} />
                <Text style={styles.contactActionText} numberOfLines={1}>
                  {email.email}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    );
  };

  if (!visible) return null;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
          <Feather name="x" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Add Member</Text>
        <View style={{ width: 44 }} />
      </View>

      {/* Search */}
      <View style={styles.searchContainer}>
        <Feather name="search" size={20} color={Colors.secondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search contacts..."
          placeholderTextColor={Colors.secondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Manual Entry Toggle */}
      <TouchableOpacity
        style={styles.manualToggle}
        onPress={() => setShowManualEntry(!showManualEntry)}
      >
        <Feather name={showManualEntry ? 'chevron-up' : 'plus'} size={20} color={Colors.primary} />
        <Text style={styles.manualToggleText}>
          {showManualEntry ? 'Hide manual entry' : 'Add by email or phone'}
        </Text>
      </TouchableOpacity>

      {/* Manual Entry */}
      {showManualEntry && (
        <View style={styles.manualEntryContainer}>
          <TextInput
            style={styles.manualInput}
            placeholder="Enter email or phone (+1234567890)"
            placeholderTextColor={Colors.secondary}
            value={manualEntry}
            onChangeText={setManualEntry}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.manualAddBtn} onPress={handleManualAdd}>
            <Text style={styles.manualAddBtnText}>Add</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Contacts List */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Loading contacts...</Text>
        </View>
      ) : permissionDenied ? (
        <View style={styles.centered}>
          <Feather name="user-x" size={48} color={Colors.secondary} />
          <Text style={styles.permissionText}>Contact access denied</Text>
          <Text style={styles.permissionSubtext}>
            Use the manual entry above to add members by email or phone number
          </Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadContacts}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredContacts}
          keyExtractor={(item) => item.id}
          renderItem={renderContact}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.centered}>
              <Feather name="users" size={48} color={Colors.secondary} />
              <Text style={styles.emptyText}>
                {search ? 'No contacts match your search' : 'No contacts found'}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  closeBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    margin: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: Spacing.sm,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  manualToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  manualToggleText: {
    fontSize: 15,
    color: Colors.primary,
    fontWeight: '600',
  },
  manualEntryContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  manualInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    fontSize: 16,
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  manualAddBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  manualAddBtnText: {
    color: Colors.textInverse,
    fontWeight: '600',
    fontSize: 15,
  },
  list: {
    paddingBottom: 100,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    borderRadius: BorderRadius.md,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textInverse,
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  contactActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  contactAction: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
    gap: 4,
  },
  contactActionText: {
    fontSize: 13,
    color: Colors.textSecondary,
    maxWidth: 150,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  loadingText: {
    marginTop: Spacing.md,
    fontSize: 15,
    color: Colors.textSecondary,
  },
  permissionText: {
    marginTop: Spacing.md,
    fontSize: 17,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  permissionSubtext: {
    marginTop: Spacing.sm,
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
  },
  retryBtnText: {
    color: Colors.textInverse,
    fontWeight: '600',
  },
  emptyText: {
    marginTop: Spacing.md,
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
