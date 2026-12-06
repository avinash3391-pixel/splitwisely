import { Tabs, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { Colors, getAvatarColor, getInitials } from '../../src/utils/colors';
import { useAuth } from '../../src/context/AuthContext';
import { useEffect, useRef } from 'react';
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useReducedMotion} from '../../src/components/Motion';

export default function TabLayout() {
  const { user, loading } = useAuth();
  const insets=useSafeAreaInsets();const reduced=useReducedMotion();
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
          height: 62+insets.bottom,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom,8),
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.3,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
              <Feather name="home" size={22} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="groups"
        options={{
          title: 'Groups',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
              <Feather name="users" size={22} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="friends-tab"
        options={{
          title: 'Friends',
          tabBarIcon: ({color, focused}) => (
            <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
              <Feather name="user-plus" size={22} color={color}/>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconContainer, focused && styles.iconContainerActive]}>
              <Feather name="bell" size={22} color={color} />
            </View>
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

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },
  iconContainer: {
    paddingVertical: 4,paddingHorizontal:12,
    borderRadius: 16,
  },
  iconContainerActive: {
    backgroundColor: Colors.primaryLight,
  },
  avatarIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarIconActive: {
    borderWidth: 2,
    borderColor: Colors.primary,
  },
  avatarText: {
    color: Colors.textInverse,
    fontSize: 11,
    fontWeight: '700',
  },
});
