import ScreenState from '../../src/components/ScreenState';
import {useUiStyles, type Palette} from '../../src/context/AppearanceContext';
import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, TouchableOpacity
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { api } from '../../src/utils/api';
import { Spacing } from '../../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Activity } from '../../src/types';

export default function ActivityScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const router=useRouter();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError,setFetchError]=useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchActivities = useCallback(async () => {
    try {
      const data = await api.get('/api/activities');
      setActivities(data);
      setFetchError(false);
    } catch (e) {
      setFetchError(true);
      console.error('Fetch activities error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchActivities();
    }, [fetchActivities])
  );

  const getIcon = (type: string) => {
    switch (type) {
      case 'expense_added': return 'plus-circle';
      case 'expense_deleted': return 'minus-circle';
      case 'settlement': return 'check-circle';
      case 'group_created': return 'users';
      case 'reminder_sent': return 'bell';
      case 'member_added': return 'user-plus';
      default: return 'edit';
    }
  };

  const getIconColor = (type: string) => {
    switch (type) {
      case 'expense_added': return Colors.success;
      case 'expense_deleted': return Colors.danger;
      case 'settlement': return Colors.purple;
      case 'group_created': return Colors.primary;
      default: return Colors.secondary;
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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
        refreshControl={
          <RefreshControl refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); fetchActivities(); }}
            tintColor={Colors.primary}
          />
        }
      >
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={styles.title}>Activity</Text><TouchableOpacity accessibilityLabel="Open notifications" onPress={()=>router.push('/notifications' as any)} style={{padding:12}}><Feather name="bell" size={24} color={Colors.primaryDark}/></TouchableOpacity></View>

        {fetchError ? <ScreenState kind="error" title="Unable to refresh activity" actionLabel="Retry" onAction={fetchActivities}/> : activities.length === 0 ? (
          <ScreenState kind="empty" icon="bell" title="No activity yet" message="Your expenses, settlements and invitations will appear here."/>
        ) : (
          activities.map((activity) => (
            <View key={activity.activity_id} style={styles.activityRow}>
              <View style={[styles.iconContainer, { backgroundColor: getIconColor(activity.type) + '15' }]}>
                <Feather name={getIcon(activity.type)} size={18} color={getIconColor(activity.type)} />
              </View>
              <View style={styles.activityContent}>
                <Text style={styles.activityText} numberOfLines={2}>{activity.description}</Text>
                <Text style={styles.activityMeta}>
                  {activity.created_by_name} · {formatDate(activity.created_at)}
                </Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24 },
  title: {
    fontSize: 28, fontWeight: '800', color: Colors.textPrimary,
    letterSpacing: -1, paddingTop: Spacing.md, paddingBottom: Spacing.lg,
  },
  emptyState: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 18, fontWeight: '600', color: Colors.textPrimary, marginTop: Spacing.md },
  emptySubtext: { fontSize: 14, color: Colors.textSecondary, marginTop: Spacing.xs },
  activityRow: {
    flexDirection: 'row', paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  iconContainer: {
    width: 40, height: 40, borderRadius: 20,
    justifyContent: 'center', alignItems: 'center', marginRight: Spacing.md,
  },
  activityContent: { flex: 1 },
  activityText: { fontSize: 15, fontWeight: '500', color: Colors.textPrimary, lineHeight: 20 },
  activityMeta: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
});
