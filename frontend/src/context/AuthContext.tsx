import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, AppState } from 'react-native';
import { syncExpenses, clearOffline } from '../utils/offline';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api } from '../utils/api';
import { getSessionToken, setSessionToken, clearSessionToken } from '../utils/session';
import { User } from '../types';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (token: string, userData: User) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
});

// Register for push notifications
async function registerForPushNotifications(user_id: string) {
  if (Platform.OS === 'web') return;
  
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return;
    
    const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return;
    const tokenResp = await Notifications.getExpoPushTokenAsync({projectId});
    await api.post('/api/register-push', {
      user_id,
      platform: Platform.OS,
      device_token: tokenResp.data,
    });
    await AsyncStorage.setItem('expo_push_device_token',tokenResp.data);
  } catch (e) {
    console.warn('Push registration failed:', e);
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async () => {
    try {
      const token = await getSessionToken();
      if (token) {
        const userData = await api.get('/api/auth/me');
        setUser(userData);
        // Register for push on app open
        registerForPushNotifications(userData.user_id);
      }
    } catch {
      await clearSessionToken().catch(()=>{});
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(()=>{
    if(!user||Platform.OS==='web')return;
    let stopped=false;
    const sync=()=>{if(!stopped&&AppState.currentState==='active')void syncExpenses(user.user_id).catch(()=>{});};
    sync();
    const subscription=AppState.addEventListener('change',sync);
    const timer=setInterval(sync,30000);
    return()=>{stopped=true;subscription.remove();clearInterval(timer);};
  },[user?.user_id]);

  const login = async (token: string, userData: User) => {
    await setSessionToken(token);
    setUser(userData);
    // Register for push on login
    registerForPushNotifications(userData.user_id);
  };

  const logout = async () => {
    try {
      const deviceToken=await AsyncStorage.getItem('expo_push_device_token');
      if(deviceToken) await api.post('/api/unregister-push',{device_token:deviceToken}).catch(()=>{});
      await api.post('/api/auth/logout', {});
      await AsyncStorage.removeItem('expo_push_device_token');
    } catch {}
    await clearSessionToken().catch(()=>{});
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const userData = await api.get('/api/auth/me');
      setUser(userData);
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
