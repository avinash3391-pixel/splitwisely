import { useEffect } from 'react';
import { Platform } from 'react-native';
import {useReducedMotion} from '../src/components/Motion';
import Head from 'expo-router/head';
import { Stack, useRouter, usePathname } from 'expo-router';
import { AuthProvider } from '../src/context/AuthContext';
import { StatusBar } from 'expo-status-bar';
import { AppearanceProvider, useAppearance } from '../src/context/AppearanceContext';
import { DefaultTheme, DarkTheme, ThemeProvider } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';

// 1. Foreground handler - MODULE SCOPE, before any component
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// 2. Android channel - MODULE SCOPE, before any component
if (Platform.OS === 'android') {
  Notifications.setNotificationChannelAsync('default', {
    name: 'Default',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'default',
  });
}

export default function RootLayout(){return <AppearanceProvider><RootNavigation/></AppearanceProvider>;}

function RootNavigation() {
  const {Colors,dark}=useAppearance();
  const base=dark?DarkTheme:DefaultTheme;
  const navigationTheme={...base,colors:{...base.colors,background:Colors.background,card:Colors.surface,text:Colors.textPrimary,border:Colors.border,primary:Colors.primary}};
  const router = useRouter();
  const path = usePathname();
  const title = (path.split('/')[1] || 'Sign in').replace('friends-tab','friends').replace(/-/g,' ');
  const reduced=useReducedMotion();

  useEffect(() => {
    if (Platform.OS === 'web') return;

    // 3. Warm tap - user taps notification while app is open
    const tapSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data || {};
        const url = (data.deeplink || data.action_url) as string;
        if (!url) return;
        if (url.startsWith('http')) void Linking.openURL(url); else router.push(url as any);
      }
    );

    // 4. Cold-start tap - user tapped notification while app was killed
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const data = response.notification.request.content.data || {};
      const url = (data.deeplink || data.action_url) as string;
      if (url) {
        if (url.startsWith('http')) void Linking.openURL(url); else router.push(url as any);
      }
    });

    // 5. Nudge denied users (weekly)
    (async () => {
      const { status, canAskAgain } = await Notifications.getPermissionsAsync();
      if (status !== 'denied' || canAskAgain) return;
      const lastNudge = await AsyncStorage.getItem('pushNudgeAt');
      const oneWeek = 7 * 24 * 60 * 60 * 1000;
      if (lastNudge && Date.now() - Number(lastNudge) <= oneWeek) return;
      // Save timestamp - next nudge check will see this
      await AsyncStorage.setItem('pushNudgeAt', String(Date.now()));
    })();

    // Cleanup
    return () => {
      tapSub.remove();
    };
  }, [router]);

  return (
    <ThemeProvider value={navigationTheme}>
    <AuthProvider>
      {Platform.OS==='web' && <Head><title>{title.charAt(0).toUpperCase()+title.slice(1)+' | Splitwisely'}</title></Head>}
      <StatusBar style={dark?"light":"dark"} />
      <Stack screenOptions={{ headerShown: false, animation: reduced?'none':'default', gestureEnabled:true, statusBarStyle:dark?'light':'dark', contentStyle:{backgroundColor:Colors.background} }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="signup" />
        <Stack.Screen name="reset-password" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="join" />
        <Stack.Screen name="group-history" />
        <Stack.Screen name="group-settings" />
        <Stack.Screen name="account-settings" />
        <Stack.Screen name="outbox" />
        <Stack.Screen name="currency-quote" />
        <Stack.Screen name="phone-login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="group/[id]" options={{ presentation: 'card' }} />
        <Stack.Screen name="expense/[id]" options={{ presentation: 'card' }} />
        <Stack.Screen name="analytics" options={{ presentation: 'card' }} />
        <Stack.Screen name="friends" options={{ presentation: 'card' }} />
        <Stack.Screen name="search" options={{ presentation: 'card' }} />
        <Stack.Screen name="recurring" options={{ presentation: 'modal' }} />
        <Stack.Screen name="add-expense" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settle-up" options={{ presentation: 'modal' }} />
        <Stack.Screen name="receipt-scanner" options={{ presentation: 'modal' }} />
      </Stack>
    </AuthProvider>
    </ThemeProvider>
  );
}
