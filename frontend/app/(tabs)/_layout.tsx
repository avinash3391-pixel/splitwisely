import {useUiStyles, type Palette} from '../../src/context/AppearanceContext';
import { Tabs, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { Colors, getAvatarColor, getInitials } from '../../src/utils/colors';
import { useAuth } from '../../src/context/AuthContext';
import { useEffect, useRef } from 'react';
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native';
import {useReducedMotion} from '../../src/components/Motion';

export default function TabLayout() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const { user, loading } = useAuth();
  const reduced=useReducedMotion();
  const router = useRouter();
  const segments = useSegments();
  const navigationState = useRootNavigationState();
  const hasRedirected = useRef(false);

  useEffect(() => {
    // Wait for navigation to be ready
    if (!navigationState?.key) return;
    
    // Redirect to login when user logs out
    if (!loading && !user && !hasRedirected.current) {
      hasRedirected.current = true;
      // Navigate to login screen
      router.replace('/');
    }
    
    // Reset flag when user logs back in
    if (user) {
      hasRedirected.current = false;
    }
  }, [user, loading, navigationState?.key]);

  // Show loading while auth state is being determined OR when user just logged out
  if (loading || !user) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  // Get avatar color and initials for the Account tab icon
  const avatarColor = getAvatarColor(user.user_id);
  const initials = getInitials(user.name);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation:reduced?'none':'fade',
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.secondary,
        tabBarStyle: {
          backgroundColor: Colors.surface,
          borderTopWidth: 1,
          borderTopColor: Colors.border,
          elevation: 0,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0,
          marginBottom: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <Feather name="home" size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="groups"
        options={{
          title: 'Groups',
          tabBarIcon: ({ color }) => (
            <Feather name="users" size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="friends-tab"
        options={{
          title: 'Friends',
          tabBarIcon: ({color}) => (
            <Feather name="user-plus" size={22} color={color}/>
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ color }) => (
            <Feather name="bell" size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Account',
          tabBarIcon: ({ focused }) => (
            <View style={[
              styles.avatarIcon, 
              { backgroundColor: avatarColor },
              focused && styles.avatarIconActive
            ]}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  avatarIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarIconActive: {
    borderWidth: 2,
    borderColor: Colors.primary,
  },
  avatarText: {
    color: '#10271F',
    fontSize: 11,
    fontWeight: '700',
  },
});
