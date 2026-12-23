import {Alert} from '../src/utils/dialog';
import {useUiStyles, type Palette} from '../src/context/AppearanceContext';
import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, Image
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../src/context/AuthContext';
import {storeReceiptDraft} from '../src/utils/receiptDraft';
import { api } from '../src/utils/api';
import { Spacing, BorderRadius, Shadows } from '../src/utils/colors';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ReceiptScannerScreen() {
  const {Colors,styles}=useUiStyles(makeStyles);
  const router = useRouter();
  const { user } = useAuth();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<any>(null);

  const pickImage = async (useCamera: boolean) => {
    try {
    const permission = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission required', 'Please grant access to continue.');
      return;
    }

    const pickerResult = useCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.7, mediaTypes: ['images'] });

    if (!pickerResult.canceled && pickerResult.assets[0]) {
      setImageUri(pickerResult.assets[0].uri);
      setImageBase64(pickerResult.assets[0].base64 || null);
      setResult(null);
    }
    } catch {
      Alert.alert('Cannot open photo', 'Check device permissions or enter your expense manually.');
    }
  };

  const scanReceipt = async () => {
    if (!imageBase64) {
      Alert.alert('Error', 'Please select an image first');
      return;
    }
    setScanning(true);
    try {
      const data = await api.post('/api/ai/scan-receipt', { image_base64: imageBase64 });
      setResult(data);
    } catch (e:any) {
      Alert.alert('Receipt scan failed', e.message || 'Enter your expense manually.');
    } finally {
      setScanning(false);
    }
  };

  const useResult=()=>{
    if(!result)return;
    storeReceiptDraft({items:(result.items||[]).map((i:any)=>({name:String(i.name||''),amount:i.price==null?'':String(i.price),participants:[]})),description:result.store||'Receipt expense',amount:String(result.total||''),currency:result.currency||user?.default_currency||'USD',date:result.date||undefined,category:result.suggested_category||'Others'});
    router.push('/add-expense');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity testID="close-receipt-scanner" onPress={() => router.back()}>
          <Feather name="x" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Scan Receipt</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={{color:Colors.textSecondary,lineHeight:22,marginBottom:12}}>Scan sends the photo to OpenAI. Remove any sensitive details first. Review the store, date, items and total before saving.</Text>
        {imageUri ? (
          <View style={styles.imageContainer}>
            <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="contain" />
            <TouchableOpacity
              testID="remove-image-btn"
              style={styles.removeImageBtn}
              onPress={() => { setImageUri(null); setImageBase64(null); setResult(null); }}
            >
              <Feather name="x" size={18} color={Colors.textInverse} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.placeholder}>
            <Feather name="image" size={48} color={Colors.border} />
            <Text style={styles.placeholderText}>Take a photo or choose from gallery</Text>
          </View>
        )}

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            testID="camera-btn"
            style={styles.actionBtn}
            onPress={() => pickImage(true)}
            activeOpacity={0.7}
          >
            <Feather name="camera" size={22} color={Colors.primary} />
            <Text style={styles.actionBtnText}>Camera</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="gallery-btn"
            style={styles.actionBtn}
            onPress={() => pickImage(false)}
            activeOpacity={0.7}
          >
            <Feather name="image" size={22} color={Colors.primary} />
            <Text style={styles.actionBtnText}>Gallery</Text>
          </TouchableOpacity>
        </View>

        {/* Scan Button */}
        {imageBase64 && !result && (
          <TouchableOpacity
            testID="scan-receipt-btn"
            style={styles.scanBtn}
            onPress={scanReceipt}
            disabled={scanning}
            activeOpacity={0.7}
          >
            {scanning ? (
              <View style={styles.scanningRow}>
                <ActivityIndicator color={Colors.textInverse} />
                <Text style={styles.scanBtnText}>Analyzing receipt...</Text>
              </View>
            ) : (
              <View style={styles.scanningRow}>
                <Feather name="zap" size={20} color={Colors.textInverse} />
                <Text style={styles.scanBtnText}>Scan with AI</Text>
              </View>
            )}
          </TouchableOpacity>
        )}

        {/* Result */}
        {result && !result.error && (
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>Review receipt details</Text>
            <Text style={{color:Colors.textSecondary,marginBottom:12}}>Confirm the amounts, currency and merchant before saving. AI extraction can be incorrect.</Text>

            {result.store && (
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Store</Text>
                <Text style={styles.resultValue}>{result.store}</Text>
              </View>
            )}

            {result.date && (
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Date</Text>
                <Text style={styles.resultValue}>{result.date}</Text>
              </View>
            )}

            {result.items && result.items.length > 0 && (
              <>
                <Text style={[styles.resultLabel, { marginTop: Spacing.md, marginBottom: Spacing.sm }]}>Items</Text>
                {result.items.map((item: any, idx: number) => (
                  <View key={idx} style={styles.itemRow}>
                    <Text style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.itemPrice}>{result.currency || ''} {typeof item.price === 'number' ? item.price.toFixed(2) : 'Unclear'}</Text>
                  </View>
                ))}
              </>
            )}

            <View style={[styles.resultRow, styles.totalRow]}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>
                {result.currency || 'USD'} {Number(result.total || 0).toFixed(2)}
              </Text>
            </View>

            {result.suggested_category && (
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Category</Text>
                <View style={styles.categoryBadge}>
                  <Text style={styles.categoryBadgeText}>{result.suggested_category}</Text>
                </View>
              </View>
            )}

            <TouchableOpacity
              testID="use-receipt-result-btn"
              style={styles.useResultBtn}
              onPress={useResult}
              activeOpacity={0.7}
            >
              <Text style={styles.useResultBtnText}>Create Expense from Receipt</Text>
            </TouchableOpacity>
          </View>
        )}

        {result?.error && (
          <View style={styles.errorCard}>
            <Feather name="alert-circle" size={24} color={Colors.danger} />
            <Text style={styles.errorText}>Failed to parse receipt. Try again with a clearer image.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles=(Colors:Palette)=>StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24, paddingTop: Spacing.lg },
  imageContainer: { position: 'relative', borderRadius: BorderRadius.md, overflow: 'hidden', marginBottom: Spacing.lg },
  previewImage: { width: '100%', height: 300, backgroundColor: Colors.surfaceSecondary },
  removeImageBtn: {
    position: 'absolute', top: 12, right: 12,
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center',
  },
  placeholder: {
    height: 250, backgroundColor: Colors.surface, borderRadius: BorderRadius.md,
    justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg,
    borderWidth: 2, borderColor: Colors.border, borderStyle: 'dashed',
  },
  placeholderText: { fontSize: 15, color: Colors.textSecondary, marginTop: Spacing.md },
  actionRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  actionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: Spacing.sm, backgroundColor: Colors.surface, borderRadius: BorderRadius.pill,
    minHeight: 52, borderWidth: 1, borderColor: Colors.border,
  },
  actionBtnText: { fontSize: 15, fontWeight: '600', color: Colors.textPrimary },
  scanBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 56, justifyContent: 'center', alignItems: 'center', marginBottom: Spacing.lg,
  },
  scanningRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  scanBtnText: { fontSize: 17, fontWeight: '600', color: Colors.textInverse },
  resultCard: {
    backgroundColor: Colors.surface, borderRadius: BorderRadius.lg,
    padding: Spacing.lg, ...Shadows.md,
  },
  resultTitle: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.md },
  resultRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  resultLabel: { fontSize: 14, fontWeight: '500', color: Colors.textSecondary },
  resultValue: { fontSize: 15, fontWeight: '600', color: Colors.textPrimary },
  itemRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: Spacing.xs, paddingLeft: Spacing.md,
  },
  itemName: { fontSize: 14, color: Colors.textPrimary, flex: 1 },
  itemPrice: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  totalRow: {
    borderTopWidth: 1, borderTopColor: Colors.border,
    marginTop: Spacing.sm, paddingTop: Spacing.md,
  },
  totalLabel: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  totalValue: { fontSize: 20, fontWeight: '800', color: Colors.success, fontVariant: ['tabular-nums'] },
  categoryBadge: {
    backgroundColor: Colors.successLight, paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs, borderRadius: BorderRadius.pill,
  },
  categoryBadgeText: { fontSize: 13, fontWeight: '600', color: Colors.success },
  useResultBtn: {
    backgroundColor: Colors.primary, borderRadius: BorderRadius.md,
    minHeight: 52, justifyContent: 'center', alignItems: 'center', marginTop: Spacing.lg,
  },
  useResultBtnText: { fontSize: 16, fontWeight: '600', color: Colors.textInverse },
  errorCard: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    backgroundColor: Colors.dangerLight, borderRadius: BorderRadius.md,
    padding: Spacing.lg,
  },
  errorText: { fontSize: 14, color: Colors.danger, flex: 1 },
});
