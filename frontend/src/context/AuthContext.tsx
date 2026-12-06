import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, AppState } from 'react-native';
import { syncExpenses, clearOffline } from '../utils/offline';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { api, ApiError } from '../utils/api';
import * as SecureStore from 'expo-secure-store';
import { getSessionToken, setSessionToken, clearSessionToken } from '../utils/session';
import { User } from '../types';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  offline: boolean;
  login: (token: string, userData: User) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  offline: false,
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
  const [offline,setOffline]=useState(false);
  const profileKey='sw2.offline_profile';
  const cacheProfile=async (u:User)=>{if(Platform.OS!=='web')await SecureStore.setItemAsync(profileKey,JSON.stringify({at:Date.now(),user:{user_id:u.user_id,name:u.name,email:u.email,default_currency:u.default_currency,default_split:u.default_split}})).catch(()=>{});};

  const checkAuth = useCallback(async () => {
    try {
      const token = await getSessionToken();
      if (token) {
        const userData = await api.get('/api/auth/me');
        setUser(userData);setOffline(false);await cacheProfile(userData);
        // Register for push on app open
        registerForPushNotifications(userData.user_id);
      }
    } catch(e:any) {
      if(!(e instanceof ApiError)||e.status>=500){
        if(Platform.OS!=='web'){try{const cached=JSON.parse(await SecureStore.getItemAsync(profileKey)||'null');if(cached&&Date.now()-cached.at<86400000){setUser(cached.user);setOffline(true);return;}}catch{}}
      }
      await clearSessionToken().catch(()=>{});setUser(null);setOffline(false);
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
    let checking=false;
    const sync=async()=>{if(stopped||checking||AppState.currentState!=='active')return;checking=true;try{const current=await api.get('/api/auth/me');if(stopped||current.user_id!==user.user_id)return;setOffline(false);await cacheProfile(current);await syncExpenses(user.user_id);}catch(e:any){if(!stopped){if(e instanceof ApiError&&e.status===401){await clearSessionToken().catch(()=>{});setUser(null);}else setOffline(true);}}finally{checking=false;}};
    sync();
    const subscription=AppState.addEventListener('change',sync);
    const timer=setInterval(sync,30000);
    return()=>{stopped=true;subscription.remove();clearInterval(timer);};
  },[user?.user_id]);

  const login = async (token: string, userData: User) => {
    await setSessionToken(token);
    setUser(userData);setOffline(false);await cacheProfile(userData);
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
    if(Platform.OS!=='web')await SecureStore.deleteItemAsync(profileKey).catch(()=>{});
    setUser(null);setOffline(false);
  };

  const refreshUser = async () => {
    try {
      const userData = await api.get('/api/auth/me');
      setUser(userData);
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, loading, offline, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
