import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { api } from './api';

const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function exportExcel(groupId?: string) {
  const base = groupId ? '/api/groups/' + encodeURIComponent(groupId) : '/api/account';
  const contents: ArrayBuffer = await api.get(base + '/export?format=xlsx');
  const bytes = new Uint8Array(contents);
  if (bytes[0] !== 80 || bytes[1] !== 75) throw new Error('Invalid workbook. Please retry.');
  const name = 'Splitwisely-' + (groupId || 'all-groups') + '-' + new Date().toISOString().slice(0,10);
  await exportFile(name + '.xlsx', contents, EXCEL);
}

export async function exportFile(name: string, content: string | ArrayBuffer, mime: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return;
  }
  if (!await Sharing.isAvailableAsync()) throw new Error('File sharing unavailable');
  const file = new File(Paths.cache, Date.now() + '-' + name);
  try {
    await file.write(content);
    await Sharing.shareAsync(file.uri, {
      mimeType: mime,
      ...(mime === EXCEL ? { UTI: 'org.openxmlformats.spreadsheetml.sheet' } : {}),
      dialogTitle: 'Save or share Splitwisely data',
    });
  } finally {
    // Android can return as soon as an app is chosen, before it reads the shared URI.
    const cleanup = () => { try { if (file.exists) file.delete(); } catch { /* app cache */ } };
    if (Platform.OS === 'android') setTimeout(cleanup, 5 * 60 * 1000);
    else cleanup();
  }
}
