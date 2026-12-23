import {useUiStyles, type Palette} from '../../src/context/AppearanceContext';
import { Tabs, Redirect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { getAvatarColor, getInitials } from '../../src/utils/colors';
import { useAuth } from '../../src/context/AuthContext';

import { View, ActivityIndicator, StyleSheet, Text } from 'react-native';
import {useReducedMotion} from '../../src/components/Motion';

export default function TabLayout() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const { user, loading } = useAuth();
  const reduced=useReducedMotion();
  if (!loading && !user) return <Redirect href="/" />;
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
      <Tabs.Screen name="overview" options={{href:null}} />
      <Tabs.Screen
        name="groups"
        options={{
          title: 'Groups',
          tabBarIcon: ({ color }) => (
            <Feather name="users" size={22} color={typeof color==="string"?color:Colors.secondary} />
          ),
        }}
      />
      <Tabs.Screen
        name="friends-tab"
        options={{
          title: 'Friends',
          tabBarIcon: ({color}) => (
            <Feather name="user-plus" size={22} color={typeof color==="string"?color:Colors.secondary}/>
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ color }) => (
            <Feather name="bell" size={22} color={typeof color==="string"?color:Colors.secondary} />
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
