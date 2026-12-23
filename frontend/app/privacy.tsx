import React from 'react';
import { ScrollView, Text, View, TouchableOpacity, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAppearance } from '../src/context/AppearanceContext';
import { useAuth } from '../src/context/AuthContext';

const sections = [
  ['Account information', 'Splitwisely stores your name, sign-in identifiers, saved preferences and session records. Email and phone services receive the address or number needed to deliver your verification code. If you choose Google or Apple sign-in, that provider shares your account identifier and verified email with Splitwisely.'],
  ['What others can see', 'Group members can see shared expenses, balances, payments, attachments and comments. They may see your contact details and your saved UPI address. A person who knows your exact email or phone number can look up your account. Share private invite links only with the intended person.'],
  ['Photos, contacts and notifications', 'Contact selection happens on your device. Only the details you choose to add are submitted. Attaching a receipt shares it with your group. If you enable notifications, delivery uses your device token and Expo push services. You can manage permissions in device settings.'],
  ['Optional services', 'Scanning sends a receipt image to OpenAI for extraction. Automatic categorization may send your expense description. Review the results before saving. Currency conversion requests a reference table without sending your expenses. A UPI handoff opens your selected payment app with the recipient and amount. Splitwisely does not verify bank transfers.'],
  ['Storage and control', 'The mobile app keeps an encrypted local expense queue and a group cache for offline use. Resolve pending expenses before deleting your account. Exported files and copies saved by other people are outside the app’s control.'],
];

export function DataNotice({ deletion = false }: { deletion?: boolean }) {
  const { Colors } = useAppearance();
  const { user } = useAuth();
  const router = useRouter();
  const support = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;
  const link = { color: Colors.primaryDark, fontWeight: '700' as const, paddingVertical: 13 };
  return <SafeAreaView style={{ flex: 1, backgroundColor: Colors.background }}>
    <ScrollView contentContainerStyle={{ padding: 22, gap: 14, maxWidth: 700, width: '100%', alignSelf: 'center' }}>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
        <Text style={link}>{router.canGoBack() ? 'Back' : 'Open Splitwisely'}</Text>
      </TouchableOpacity>
      <Text accessibilityRole="header" style={{ fontSize: 27, fontWeight:'800', color:Colors.textPrimary }}>
        {deletion ? 'Delete your Splitwisely account' : 'Splitwisely privacy'}
      </Text>
      {(!deletion ? sections : []).concat([
        ['How to delete your account', 'Sign in again. Open Account → Privacy, preferences & data export. Settle outstanding balances and transfer ownership of shared groups. Type DELETE and select Permanently delete account.'],
        ['What remains', 'Deletion removes your profile details, credentials, sessions, uploaded receipts and comments. Shared transactions retain a deleted-member identifier so others can reconcile balances. Free text, activity records and previously exported copies may still contain personal information.']
      ]).map(([heading, text]) => <View key={heading} style={{ gap: 5 }}>
        <Text accessibilityRole="header" style={{ color:Colors.textPrimary,fontSize:17,fontWeight:'700' }}>{heading}</Text>
        <Text style={{ color:Colors.textSecondary,lineHeight:23,fontSize:16 }}>{text}</Text>
      </View>)}
      <TouchableOpacity accessibilityRole="link" onPress={() => router.push(user ? '/account-settings' : '/')}>
        <Text style={link}>{user ? 'Open account settings' : 'Sign in to manage your account'}</Text>
      </TouchableOpacity>
      {support && <TouchableOpacity accessibilityRole="link" onPress={()=>void Linking.openURL('mailto:'+support+'?subject=Splitwisely%20account%20request')}>
        <Text selectable style={link}>Need help with privacy or deletion? Email {support}</Text>
      </TouchableOpacity>}
    </ScrollView>
  </SafeAreaView>;
}

export default function Privacy() { return <DataNotice/>; }
